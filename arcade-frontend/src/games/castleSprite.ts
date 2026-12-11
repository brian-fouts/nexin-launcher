// Castle Squabble's castles: Tower Defense's castle (Kenney Castle Kit, CC0; src/td is a copy of its render code)
// rendered in 3D, seen from above at an angle, and drawn into the 2D game. Owner: "the tower defense castle should
// be used in castle fight". One small offscreen renderer draws both castles. P3 (docs/arcade/castle-squabble.md
// "Performance"): each castle's static pieces are merged per look (castleMerge.ts, ≤ 8 draws a render with fire and
// smoke), the sprite is re-rendered only when its stage, fire, colour or size changes or at 10 Hz while it smokes or
// burns (castleLook.ts castleNeedsRender), and the shadow map is redrawn only when the merged pieces change.
import * as THREE from "three";
import { buildCastle, type Castle } from "../td/render/castle";
import { loadArt } from "../td/render/art";
import { loadRock, setPlayer, stoneAll } from "./stoneShader";
import { Particles, type FX } from "../td/render/particles";
import { CASTLE_VIEW, castleBurning, castleNeedsRender, castleStage, fxPointScale, type CastleLook } from "./castleLook";
import { HIDDEN_LAYER, mergeStatic } from "./castleMerge";
import { perfEnabled, perfRenderer } from "./castlePerf";

function softDot(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,0.75)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

type One = { scene: THREE.Scene; castle: Castle; fx: FX; out: HTMLCanvasElement;
  /** the merged static pieces drawn in place of the castle's own; `dirty`: re-merge (and redraw the shadow) next render */
  merged: THREE.Mesh[]; dirty: boolean; look: CastleLook | null;
  /** the px its smoke and fire are scaled for (fxPointScale) */
  fxPx: number };

export class CastleSprites {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.OrthographicCamera(-CASTLE_VIEW, CASTLE_VIEW, CASTLE_VIEW, -CASTLE_VIEW, 1, 200);
  private ones: One[] = [];
  private t = 0;
  private last = performance.now();
  private size = 0;

  /** Two castles: team 0 on the left (gate facing right, toward the enemy), team 1 on the right. */
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // redrawn only when a castle's merged pieces change (P3)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    perfRenderer(this.renderer, "castles");
    if (perfEnabled()) (window as any).__castleSprites = this; // the bench can look inside
    // from above and a little to the south, so walls and towers show their faces (the game is seen from above)
    this.camera.position.set(0, 50, 46);
    this.camera.lookAt(0, 0, 0);
    const dot = softDot();
    for (const tm of [0, 1]) {
      const scene = new THREE.Scene();
      const sun = new THREE.DirectionalLight("#fff7ee", 2.6);
      sun.position.set(-20, 40, 25);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      // as the buildings' bake (in castle units, ~9x a kit tile): no shadow acne darkening the lit walls
      sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.15;
      Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 120 });
      scene.add(sun, new THREE.HemisphereLight("#dfeaf7", "#5d6b3c", 1.2));
      const fx = { glow: new Particles(600, dot, true), smoke: new Particles(600, dot, false) };
      scene.add(fx.glow.points, fx.smoke.points);
      const castle = buildCastle(0, 0, 16, gate(tm));
      scene.add(castle.group);
      const out = document.createElement("canvas");
      this.ones.push({ scene, castle, fx, out, merged: [], dirty: true, look: null, fxPx: 0 });
    }
    Promise.all([loadArt(), loadRock().catch(() => null)]).then(([art, rock]) => {
      this.ones.forEach((o, tm) => {
        const next = buildCastle(0, 0, 16, gate(tm), art.castle);
        stoneAll(next.group, rock, 0.08); // the same stone as every other building (the castle is in metres x16)
        next.setStage(o.castle.stage);
        next.setBurning(o.castle.burning);
        o.scene.remove(o.castle.group);
        o.scene.add(next.group);
        o.castle = next;
        o.dirty = true;
      });
    }).catch(() => { /* the hand-built castle stays */ });
  }

  /** Both castles for their health fractions, each with its side's colour (CSS hex: the first seated player's, on the
   *  keep and tower roofs and the banners; stone stays grey); one canvas per team (±CASTLE_VIEW units), re-rendered
   *  only when needed (castleNeedsRender), otherwise the last one. */
  render(fracs: number[], sizePx: number, now: number, colors: string[]): HTMLCanvasElement[] {
    this.t += Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const px = Math.max(64, Math.min(512, Math.round(sizePx * Math.min(2, window.devicePixelRatio || 1))));
    const nexts = this.ones.map((o, tm) => {
      const f = fracs[tm] ?? 1;
      const stage = castleStage(f), burning = castleBurning(f);
      if (o.castle.stage !== stage) { o.castle.setStage(stage); o.dirty = true; }
      if (o.castle.burning !== burning) o.castle.setBurning(burning);
      return { stage, burning, color: colors[tm] ?? "", px };
    });
    const want = this.ones.map((o, tm) => o.dirty || castleNeedsRender(o.look, nexts[tm], now));
    // only smoke and fire moving in both: the staler one this frame, the other next (one castle render a frame)
    const animOnly = this.ones.map((o, tm) => want[tm] && !o.dirty && !!o.look && sameLook(o.look, nexts[tm]));
    if (animOnly[0] && animOnly[1]) want[this.ones[0].look!.t <= this.ones[1].look!.t ? 1 : 0] = false;
    const outs = this.ones.map((o, tm) => {
      const next = nexts[tm];
      if (!want[tm]) return o.out;
      // smoke and fire move by the time since this castle's last render (≤ 0.1 s steps, as before)
      let dt = o.look ? Math.min(0.3, (now - o.look.t) / 1000) : 0;
      o.castle.group.updateMatrixWorld(true);
      while (dt > 0) {
        const step = Math.min(0.1, dt);
        o.castle.update(this.t - dt + step, step, o.fx);
        o.fx.glow.update(step);
        o.fx.smoke.update(step);
        dt -= step;
      }
      if (o.dirty) this.remerge(o);
      if (px !== this.size) { this.renderer.setSize(px, px, false); this.size = px; }
      if (o.fxPx !== px) { // smoke and fire sized to the sprite, as at the game zoom (setViewportHeight's scale is px x 0.9)
        o.fxPx = px;
        o.fx.glow.setViewportHeight(fxPointScale(px) / 0.9);
        o.fx.smoke.setViewportHeight(fxPointScale(px) / 0.9);
      }
      setPlayer(colors[tm] ?? null); // the side's colour on its roofs and banners, as on its buildings
      this.renderer.render(o.scene, this.camera);
      if (o.out.width !== px) { o.out.width = px; o.out.height = px; }
      const g = o.out.getContext("2d")!;
      g.clearRect(0, 0, px, px);
      g.drawImage(this.renderer.domElement, 0, 0);
      o.look = { ...next, t: now };
      return o.out;
    });
    setPlayer(null);
    return outs;
  }

  /** Merges the castle's shown static pieces (its own move to HIDDEN_LAYER) and redraws the shadow with them. */
  private remerge(o: One) {
    for (const m of o.merged) { o.scene.remove(m); m.geometry.dispose(); }
    const { meshes, sources } = mergeStatic(o.castle.group);
    for (const s of sources) s.layers.set(HIDDEN_LAYER);
    o.scene.add(...meshes);
    o.merged = meshes;
    o.dirty = false;
    this.renderer.shadowMap.needsUpdate = true;
  }

  dispose() { this.renderer.dispose(); }
}

const sameLook = (a: CastleLook, b: Omit<CastleLook, "t">) =>
  a.stage === b.stage && a.burning === b.burning && a.color === b.color && a.px === b.px;

/** The gate faces the enemy: team 0 (left) opens to +x, team 1 (right) to -x. */
function gate(tm: number): number {
  return tm === 0 ? Math.PI / 2 : -Math.PI / 2;
}

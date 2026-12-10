// Castle Squabble's castles: Tower Defense's castle (Kenney Castle Kit, CC0; src/td is a copy of its render code)
// rendered in 3D, seen from above at an angle, and drawn into the 2D game. Owner: "the tower defense castle should
// be used in castle fight". One small offscreen renderer draws each castle per frame (they smoke and burn).
import * as THREE from "three";
import { buildCastle, type Castle } from "../td/render/castle";
import { loadArt } from "../td/render/art";
import { loadRock, setPlayer, stoneAll } from "./stoneShader";
import { Particles, type FX } from "../td/render/particles";
import { CASTLE_VIEW, castleBurning, castleStage } from "./castleLook";
import { perfRenderer } from "./castlePerf";

function softDot(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,0.75)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

type One = { scene: THREE.Scene; castle: Castle; fx: FX; out: HTMLCanvasElement };

export class CastleSprites {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.OrthographicCamera(-CASTLE_VIEW, CASTLE_VIEW, CASTLE_VIEW, -CASTLE_VIEW, 1, 200);
  private ones: One[] = [];
  private t = 0;
  private last = performance.now();
  private px = 256;

  /** Two castles: team 0 on the left (gate facing right, toward the enemy), team 1 on the right. */
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    perfRenderer(this.renderer, "castles");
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
      this.ones.push({ scene, castle, fx, out });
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
      });
    }).catch(() => { /* the hand-built castle stays */ });
  }

  /** Renders both castles for their health fractions, each with its side's colour (CSS hex: the first seated player's,
   *  on the keep and tower roofs and the banners; stone stays grey); returns one canvas per team (±CASTLE_VIEW units). */
  render(fracs: number[], sizePx: number, now: number, colors: string[]): HTMLCanvasElement[] {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    const px = Math.max(64, Math.min(512, Math.round(sizePx * Math.min(2, window.devicePixelRatio || 1))));
    if (px !== this.px) this.px = px;
    this.renderer.setSize(px, px, false);
    const outs = this.ones.map((o, tm) => {
      const f = fracs[tm] ?? 1;
      if (o.castle.stage !== castleStage(f)) o.castle.setStage(castleStage(f));
      if (o.castle.burning !== castleBurning(f)) o.castle.setBurning(castleBurning(f));
      o.castle.group.updateMatrixWorld(true);
      o.castle.update(this.t, dt, o.fx);
      o.fx.glow.update(dt);
      o.fx.smoke.update(dt);
      setPlayer(colors[tm] ?? null); // the side's colour on its roofs and banners, as on its buildings
      this.renderer.render(o.scene, this.camera);
      if (o.out.width !== px) { o.out.width = px; o.out.height = px; }
      const g = o.out.getContext("2d")!;
      g.clearRect(0, 0, px, px);
      g.drawImage(this.renderer.domElement, 0, 0);
      return o.out;
    });
    setPlayer(null);
    return outs;
  }

  dispose() { this.renderer.dispose(); }
}

/** The gate faces the enemy: team 0 (left) opens to +x, team 1 (right) to -x. */
function gate(tm: number): number {
  return tm === 0 ? Math.PI / 2 : -Math.PI / 2;
}

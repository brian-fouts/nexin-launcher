// The ice games' landscape, rendered in 3D under the 2D game layer: the shared ice art (src/art/iceLand.ts, the
// matchmaker's Terrain page) seen straight down, drawn into the game canvas each frame. Owner: "the ice maze thing
// looks like a prototype"; flat coloured tiles are replaced by real snow, ice, sea and pines.
import * as THREE from "three";
import { IceLand, iceSky } from "../art/iceLand";
import type { Ripple } from "../art/iceRipples";
import { boardKey, boardMap, toMetres } from "./iceBoardLogic";
import { IceMonsters } from "./iceMonsters";
import type { Placed } from "./iceMonstersLogic";

export class IceBoard {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 200);
  private sun = new THREE.DirectionalLight("#fff4e6", 2.6);
  private land: IceLand | null = null;
  private monsters = new IceMonsters();
  private placed: Placed[] = [];
  private key = "";
  private last = performance.now();

  constructor() {
    // not in the page: each frame is copied into the game's 2D canvas (preserveDrawingBuffer keeps it readable)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    iceSky(this.renderer, this.scene);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight("#cfe0f5", "#8796a8", 1.1));
    this.scene.add(this.monsters.group);
  }

  /** Where the monsters are now (metres); they're drawn on the next render. */
  setMonsters(list: Placed[]) { this.placed = list; }

  /** Builds the landscape for a level (only when the map changes). */
  setLevel(level: number, map: string[], ripples: Ripple[] = []) {
    const key = boardKey(level, map) + JSON.stringify(ripples);
    if (key === this.key) return;
    this.key = key;
    this.land?.dispose();
    this.land = new IceLand(boardMap(map), { margin: 1, ripples });
    this.scene.add(this.land.group);
    const W = this.land.width, H = this.land.depth;
    // straight down, exactly the map (the 2D layer draws players and monsters in the same rectangle)
    Object.assign(this.camera, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2 });
    this.camera.position.set(W / 2, 100, H / 2);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(W / 2, 0, H / 2);
    this.camera.updateProjectionMatrix();
    const r = Math.max(W, H) * 0.62, sc = this.sun.shadow.camera;
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 160 });
    sc.updateProjectionMatrix();
    this.sun.position.set(W / 2 - 30, 45, H / 2 + 24);
    this.sun.target.position.set(W / 2, 0, H / 2);
  }

  /**
   * Renders at `w` x `h` CSS pixels and returns the canvas to draw (null before a level is set). `rect` = the part of
   * the map in view, in server units [x0, y0, x1, y1] (big maps scroll; default the whole map).
   */
  render(w: number, h: number, now: number, rect?: [number, number, number, number]): HTMLCanvasElement | null {
    if (!this.land || w < 2 || h < 2) return null;
    if (rect) {
      const [mx0, mz0] = toMetres(rect[0], rect[1]), [mx1, mz1] = toMetres(rect[2], rect[3]);
      const cx = (mx0 + mx1) / 2, cz = (mz0 + mz1) / 2, hw = (mx1 - mx0) / 2, hd = (mz1 - mz0) / 2;
      Object.assign(this.camera, { left: -hw, right: hw, top: hd, bottom: -hd });
      this.camera.position.set(cx, 100, cz);
      this.camera.lookAt(cx, 0, cz);
      this.camera.updateProjectionMatrix();
      // the sun's shadows cover what's in view (a big map can't fit one shadow map)
      const r = Math.max(hw, hd) * 1.3, sc = this.sun.shadow.camera;
      Object.assign(sc, { left: -r, right: r, top: r, bottom: -r });
      sc.updateProjectionMatrix();
      this.sun.position.set(cx - 30, 45, cz + 24);
      this.sun.target.position.set(cx, 0, cz);
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = this.renderer.domElement;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.land.update(dt, now, false); // no falling snow from straight above: it only speckles the board
    this.monsters.update(this.placed, dt);
    this.renderer.render(this.scene, this.camera);
    return c;
  }

  dispose() {
    this.monsters.dispose();
    this.land?.dispose();
    this.renderer.dispose();
  }
}

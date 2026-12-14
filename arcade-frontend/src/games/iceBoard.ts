// The ice games' landscape, rendered in 3D under the 2D game layer: the shared ice art (src/art/iceLand.ts, the
// matchmaker's Terrain page) seen straight down, drawn into the game canvas each frame. Owner: "the ice maze thing
// looks like a prototype"; flat coloured tiles are replaced by real snow, ice, sea and pines.
import * as THREE from "three";
import { IceLand, iceSky } from "../art/iceLand";
import type { Ripple } from "../art/iceRipples";
import { boardMargin, CULL_CELL, CULL_MARGIN, METRES_PER_TILE, SCENERY_CHUNK, boardKey, boardMap, cullCellOf, overlaps, pinesClearOfPaths, toMetres, type Box } from "./iceBoardLogic";
import { treeSpots } from "../art/terrainLogic";
import { tiltCamera } from "./iceBoardCamera";
import { shadowBox } from "./iceBoardShadow";
import { IceMonsters } from "./iceMonsters";
import type { Placed } from "./iceMonstersLogic";

/** The safety-net snowfield (metres across) and its height: below the lowest ground of any board (sea floors
 *  included), so inside the board it is always hidden under the drifts. */
export const SNOWFIELD_SIZE = 2000;
export const SNOWFIELD_Y = -3;

export class IceBoard {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 400);
  private sun = new THREE.DirectionalLight("#fff4e6", 2.6);
  private land: IceLand | null = null;
  private monsters = new IceMonsters();
  private placed: Placed[] = [];
  private key = "";
  private field = new THREE.Mesh(new THREE.PlaneGeometry(SNOWFIELD_SIZE, SNOWFIELD_SIZE),
    new THREE.MeshStandardMaterial({ color: "#e4edf6", roughness: 0.95 }));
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
    // a plain snowfield under the drifts, far past the board's buffer: on a window wider than the buffer covers, the
    // view still ends in snow, never in the sky colour (step 11; one quad, no shadows)
    this.field.rotateX(-Math.PI / 2);
    this.field.position.y = SNOWFIELD_Y;
    this.scene.add(this.field);
  }

  private framesSinceLevel = 0;

  /** Loading screen: everything for this level is built and has been drawn a few times (textures from the cache
   *  applied, shaders compiled), and no monster is still being made. */
  loadSteps(): { done: number; total: number } {
    const m = this.monsters;
    return { done: (this.land ? 1 : 0) + Math.min(3, this.framesSinceLevel) + m.made, total: 4 + m.made + m.loading };
  }
  get ready() { return !!this.land && this.framesSinceLevel >= 3 && this.monsters.loading === 0; }

  /** Where the monsters are now (metres); they're drawn on the next render. */
  setMonsters(list: Placed[]) { this.placed = list; }

  /** Is this character kind (e.g. a player's hero) on the board as a loaded model? */
  has(kind: string): boolean { return this.monsters.has(kind); }

  /** Builds the landscape for a level (only when the map changes). */
  setLevel(level: number, map: string[], ripples: Ripple[] = []) {
    const key = boardKey(level, map) + JSON.stringify(ripples);
    if (key === this.key) return;
    this.key = key;
    this.framesSinceLevel = 0;
    this.land?.dispose();
    const board = boardMap(map);
    // the camera looks forward and down: no pines standing where they would cover the path (iceBoardLogic.ts)
    // the landscape buffer (step 11): drifts, pines and props boardMargin tiles past the map's edge all round
    const margin = boardMargin(board);
    this.land = new IceLand(board, { margin, ripples, trees: pinesClearOfPaths(treeSpots(board, margin), board), batch: SCENERY_CHUNK });
    this.scene.add(this.land.group);
    this.cellLand(this.land);
    const W = this.land.width, H = this.land.depth;
    // angled forward, framing exactly the map (the 2D layer draws players in the same rectangle; iceBoardCamera.ts)
    tiltCamera(this.camera, W / 2, H / 2, W / 2, H / 2);
    const r = Math.max(W, H) * 0.62, sc = this.sun.shadow.camera;
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 160 });
    sc.updateProjectionMatrix();
    this.sun.position.set(W / 2 - 30, 45, H / 2 + 24);
    this.sun.target.position.set(W / 2, 0, H / 2);
    this.field.position.x = W / 2; this.field.position.z = H / 2;
  }

  /** Cells of the land's pieces, hidden whole when out of view (CULL_CELL). */
  private cells: { g: THREE.Group; box: Box }[] = [];

  /** Moves the land's pieces into cells (iceBoardLogic CULL_CELL) and freezes its matrices: it never moves. */
  private cellLand(land: IceLand) {
    this.cells = [];
    const byKey = new Map<string, { g: THREE.Group; box: Box }>();
    land.group.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    land.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh) meshes.push(o as THREE.Mesh); });
    const b = new THREE.Box3(), cell = CULL_CELL * METRES_PER_TILE;
    for (const m of meshes) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      b.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
      const box: Box = [b.min.x, b.min.z, b.max.x, b.max.z];
      const key = cullCellOf(box, cell);
      if (!key) continue; // the whole-map layers stay as they are
      let c = byKey.get(key);
      if (!c) { c = { g: new THREE.Group(), box }; byKey.set(key, c); land.group.add(c.g); this.cells.push(c); }
      else c.box = [Math.min(c.box[0], box[0]), Math.min(c.box[1], box[1]), Math.max(c.box[2], box[2]), Math.max(c.box[3], box[3])];
      c.g.attach(m);
    }
    land.group.updateMatrixWorld(true);
    land.group.matrixWorldAutoUpdate = false; // static: no matrix walk over the board every frame
  }

  /**
   * Renders at `w` x `h` CSS pixels and returns the canvas to draw (null before a level is set). `rect` = the world in
   * view, in server units [x0, y0, x1, y1] (the whole view, past the map's edge into the buffer; default the map).
   */
  render(w: number, h: number, now: number, rect?: [number, number, number, number]): HTMLCanvasElement | null {
    if (!this.land || w < 2 || h < 2) return null;
    let view: [number, number, number, number] | null = null;
    if (rect) {
      const [mx0, mz0] = toMetres(rect[0], rect[1]), [mx1, mz1] = toMetres(rect[2], rect[3]);
      const cx = (mx0 + mx1) / 2, cz = (mz0 + mz1) / 2, hw = (mx1 - mx0) / 2, hd = (mz1 - mz0) / 2;
      view = [mx0, mz0, mx1, mz1];
      tiltCamera(this.camera, cx, cz, hw, hd);
      // the sun's shadows cover what's in view (a big map can't fit one shadow map): a box fitted to the view's ground
      this.sun.position.set(cx - 30, 45, cz + 24);
      this.sun.target.position.set(cx, 0, cz);
      const sc = this.sun.shadow.camera;
      Object.assign(sc, shadowBox(this.sun.position, this.sun.target.position, view));
      sc.updateProjectionMatrix();
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = this.renderer.domElement;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (view) for (const c of this.cells) c.g.visible = overlaps(c.box, view, CULL_MARGIN);
    this.land.update(dt, now, false); // no falling snow from straight above: it only speckles the board
    this.monsters.update(this.placed, dt, view);
    this.renderer.render(this.scene, this.camera);
    if (this.monsters.loading === 0) this.framesSinceLevel++;
    return c;
  }

  dispose() {
    this.monsters.dispose();
    this.field.geometry.dispose(); (this.field.material as THREE.Material).dispose();
    this.land?.dispose();
    this.renderer.dispose();
  }
}

// Capture the Flag's 3D view (three.js), copied each frame into the game's 2D canvas like Chonk Sticks' orcs, so the
// shared HUD and the 2D name plates sit on top. A high, steep, slightly tilted camera; the arena (flintlockArena.ts
// layout, flintlockArenaView.ts meshes: textured floors per level, cliff faces, kit walls and stairs, the arena's light
// and sky) drawn once its art is in; the plan-18 Gunner in team-dyed cloaks (flintlockGunner.ts); real props, flag
// rooms and pooled effects (flintlockProps.ts). No primitive stand-ins: until the arena and the Gunner art are in, the
// HUD shows the loading line, and on a failure its error (the C3 load gate).
import * as THREE from "three";
import { Heights, gunnerFeet, rayGround, type Static } from "./flintlockLogic";
import { WALL_DRAW, arenaLayout, easeGround, loadGate, stairY, type ArenaStatus, type Layout } from "./flintlockArena";
import { arenaFetchUrls, arenaTextureUrls } from "./flintlockArenaTextures";
import { ArenaView } from "./flintlockArenaView";
import { KIT_PIECES, kitUrl, parseGlb, type Kit, type KitMesh } from "./flintlockKit";
import { Gunner, UNITS_PER_M, loadGunnerArt, type GunnerArt } from "./flintlockGunner";
import { Props } from "./flintlockProps";
import { GraceRings, graceFrac, graceLeft } from "./flintlockGrace";
import { base } from "./flintlockAssets";
import { artUrl } from "../artVersion";
import { BRAZIER_PATH } from "./flintlockRooms";
import { CAM } from "./flintlockArena";
import { muzzleFx } from "../art/longGuns";

const RUN = 250; // the server's run speed (haste x1.4, tar x0.5): drives the run clip's pace

/** jz: feet above the ground under the Gunner (a jump; 0 on the ground), blended like x/y. */
/** input: steering on (flintlockAnim moveInput): decides the land -> run hand-off (A4). */
/** dead: a body (d09785f7), lies until the respawn. rel: the move-vs-aim angle for the legs (flintlockLogic moveRel;
 *  undefined keeps the last). cranking: the volley gun cranking (the walk set, half speed). */
export type PlayerDraw = { id: string; tm: number; x: number; y: number; a: number; moving: boolean; jz: number; input?: boolean;
  firing: boolean; carry: number; shield: number | boolean; buffs: string[]; tar?: boolean; dead?: boolean; rel?: number;
  cranking?: boolean }; // shield: the server's `sh`
// gz: eased drawn ground, st: on a ramp tile last frame, rel: the legs' last move-vs-aim angle, feet: drawn feet height,
// snap: a spawn event came (FD4)
type Actor = { g: Gunner; tm: number; seen: number; gz: number | null; st: boolean; rel: number; feet: number; snap: boolean };
/** A shot waiting for its Gunner's muzzle flash this frame: the ball is then drawn from the flash (AD8). */
type Launch = { pid: string; x: number; y: number; flashes: number };
export const GUN_Z = 46; // the server's GUN_Z: shots leave at this height above the feet
const VOLLEY_SLOW = 0.5; // the server's GUNS.volley.slow: cranking walks at half speed

export class FlintScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(CAM.fov, 1, 10, CAM.far);
  private scene = new THREE.Scene();
  private metres = new THREE.Group(); // the Gunners and their guns: longGuns.ts works in metres (docs/tech C6)
  private hs: Heights | null = null;
  private st: Static | null = null;
  private actors = new Map<string, Actor>();
  private art: GunnerArt | null = null;
  private artState: ArenaStatus = "loading";
  readonly props = new Props();
  readonly grace = new GraceRings(); // the spawn-grace rings, pooled (F8)
  private roomsBuilt = false;
  private propsIn: Promise<boolean>; // the props (pools, cloth, decals) loaded: awaited inside the arena's load gate (L9)
  private look = new THREE.Vector3();
  private dead = false;
  private viewH = 0;
  private sun = new THREE.DirectionalLight("#fff0dc", 2.6);
  private hemi = new THREE.HemisphereLight("#dfe8f2", "#3a3530", 1.4);
  private arenaView: ArenaView | null = null;
  private arenaState: ArenaStatus = "loading";
  private arenaToken = 0;
  private layout: Layout | null = null;
  private launches: Launch[] = []; // at most a few per frame, cleared every frame

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor("#14171a");
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.scene.fog = new THREE.Fog("#14171a", 1400, 2600);
    // exactly two lights (L5); flintlockArenaView sets them to the arena's look
    this.sun.position.set(-600, 1200, 400);
    this.metres.scale.setScalar(UNITS_PER_M);
    this.scene.add(this.sun, this.hemi, this.metres, this.props.group, this.grace.group);
    loadGunnerArt().then((art) => this.warmGunners(art)).then(() => { if (!this.dead) this.artState = "ready"; })
      .catch((e) => { console.error("[capture-the-flag] Gunner art failed to load", e); this.artState = "error"; });
    // L9: the props are part of the arena's load gate (arena()): rooms and pools are built and compiled before "ready"
    this.propsIn = this.props.load().then(() => true, (e) => { console.error("[capture-the-flag] props failed to load", e); return false; });
  }

  get usingArt() { return this.art !== null; }

  /** L4 (step 5 review: the first frame with 12 Gunners took 52.6 ms): inside the load gate, compile the Gunner
   *  programs (both teams, with and without the shield sheen, plus the gun) and upload their shared geometry with one
   *  hidden draw, so the first frame with players only clones skeletons. The warm-up Gunners are thrown away. */
  private async warmGunners(art: GunnerArt) {
    if (this.dead) return;
    this.art = art;
    const ws = [0, 1, 0, 1].map((t) => new Gunner(art, t, this.metres));
    ws.slice(2).forEach((w, t) => w.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && art.mats[t].includes((o as THREE.Mesh).material as THREE.Material)) (o as THREE.Mesh).material = art.mats[t][1]; }));
    try {
      const r = this.renderer as THREE.WebGLRenderer & { compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<unknown> };
      if (r.compileAsync) await r.compileAsync(this.scene, this.camera); else r.compile(this.scene, this.camera);
      if (!this.dead) r.render(this.scene, this.camera); // still behind the HUD's loading line
    } finally {
      ws.forEach((w) => w.dispose());
    }
  }

  /** What the HUD shows: loading until the arena and the Gunners are in; an error if either failed. */
  get arenaStatus(): ArenaStatus {
    if (this.arenaState === "error" || this.artState === "error") return "error";
    return this.arenaState === "ready" && this.artState === "ready" ? "ready" : "loading";
  }

  /** Build the arena from the server's static info (once per connection): fetch only this arena's textures inside the
   *  load gate, then build the static meshes, upload every texture and compile every material before the first frame. */
  arena(st: Static) {
    if (this.st && this.st.arena === st.arena) return;
    this.st = st;
    this.hs = new Heights(st.grid, st.tile, st.lh, st.wall_h);
    this.arenaView?.dispose();
    this.arenaView = null;
    this.arenaState = "loading";
    this.props.clearRooms();
    this.roomsBuilt = false;
    const token = ++this.arenaToken;
    let layout: Layout;
    this.layout = null;
    try { layout = arenaLayout(st); } catch (e) { console.error(e); this.arenaState = "error"; return; }
    this.layout = layout;
    const urls = arenaTextureUrls(layout.arena), fetchUrls = arenaFetchUrls(layout.arena);
    const loader = new THREE.TextureLoader(), files = new THREE.FileLoader().setResponseType("arraybuffer");
    // kit arenas: the castle kit GLBs (read raw, never their colormap) inside the same gate (C3)
    const kitNames = layout.kit ? KIT_PIECES : [];
    // and the flag rooms' brazier (geometry only: it takes the arena's stone set)
    const tasks: (() => Promise<THREE.Texture | KitMesh>)[] = [
      ...fetchUrls.map((u) => () => loader.loadAsync(u)),
      ...kitNames.map((n) => () => files.loadAsync(kitUrl(n, base())).then((b) => parseGlb(b as ArrayBuffer, n))),
      () => files.loadAsync(artUrl(base() + BRAZIER_PATH)).then((b) => parseGlb(b as ArrayBuffer, "brazier")),
    ];
    Promise.all([loadGate(tasks), this.propsIn]).then(([got]) => {
      const texs = got.slice(0, urls.length) as THREE.Texture[];
      if (this.dead || token !== this.arenaToken) { texs.forEach((t) => t.dispose()); return; }
      const kit = layout.kit ? Object.fromEntries(kitNames.map((n, i) => [n, got[urls.length + i]])) as Kit : null;
      const brazier = got[got.length - 1] as KitMesh;
      const view = new ArenaView(layout, new Map(urls.map((u, i) => [u, texs[i]])), this.renderer.capabilities.getMaxAnisotropy(), kit, brazier);
      view.applyLook(this.sun, this.hemi, this.scene.fog as THREE.Fog, this.renderer);
      this.scene.add(view.group);
      this.arenaView = view; // disposed with the scene even while it compiles
      // L9: the flag rooms and every props pool are in the scene before the one compile and the one hidden draw, so
      // nothing links a program or uploads a buffer after "ready" (the live first frames linked 3-8 programs)
      this.rooms();
      for (const t of this.props.textures) this.renderer.initTexture(t);
      this.props.warm(true);
      muzzleFx(this.metres); // the Gunners' muzzle flash/pellet/smoke pool (a ShaderMaterial), else made on the first shot
      this.grace.begin(); this.grace.put(0, -1e4, 0, 1); this.grace.end(); // one spawn-grace ring, shown for the warm draw
      return view.prepare(this.renderer, this.scene, this.camera).then(() => {
        if (this.dead || token !== this.arenaToken) return;
        this.renderer.render(this.scene, this.camera); // L4: uploads the arena's buffers inside the gate (behind the loading line)
        this.props.warm(false);
        this.grace.begin(); this.grace.end(); // the warm ring hidden again
        this.arenaState = "ready";
      }).finally(() => this.props.warm(false));
    }).catch((e) => { // a failed fetch, a bad GLB or a failed compile: the HUD error, no fallback shapes (C3)
      if (token !== this.arenaToken) return;
      console.error("Flintlock arena art failed to load", e);
      this.arenaState = "error";
    });
  }

  /** The flag rooms (base flag, banners, braziers), inside the load gate once both the arena and the props are in. */
  private rooms() {
    if (this.dead || this.roomsBuilt || !this.st || !this.props.ready || !this.arenaView) return;
    const holder = new THREE.Group();
    holder.name = "ff-rooms";
    this.props.rooms(this.arenaView.rooms, holder);
    this.arenaView?.group.add(holder);
    this.roomsBuilt = true;
  }

  /** Draw height under a world point: the server's ground, except on kit stairs, where things stand on the treads
   *  (stairY; draw-only, picking and aim still use rayGround on the server's heights). */
  ground(x: number, y: number) {
    if (!this.hs) return 0;
    return (this.layout && stairY(this.layout, x, y)) ?? this.hs.ground(x, y);
  }

  resize(w: number, h: number, dpr: number) {
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    const c = this.renderer.domElement;
    if (c.width !== W || c.height !== H) {
      this.renderer.setSize(W, H, false);
      this.camera.aspect = W / H;
      this.camera.updateProjectionMatrix();
    }
    if (H !== this.viewH) { this.viewH = H; this.props.setViewportHeight(H); }
  }

  /** The eased ground a Gunner is drawn on (easeGround), for overlays that ride it; null if not drawn. */
  drawnGround(id: string): number | null { return this.actors.get(id)?.gz ?? null; }

  /** Point the camera at a world spot (follow you; watchers: the middle). `zoom` > 1 moves it in along its own line of
   *  sight (same angle and fov; the motion preview's close look at the game camera). */
  follow(x: number, y: number, far = false, zoom = 1) {
    const k = (far ? CAM.farK : 1) / zoom;
    this.look.lerp(new THREE.Vector3(x, this.ground(x, y), y), this.look.lengthSq() ? 0.18 : 1);
    this.camera.position.set(this.look.x, this.look.y + CAM.up * k, this.look.z + CAM.back * k);
    this.camera.lookAt(this.look);
  }

  /** The world point under a canvas pixel (CSS px), or null. */
  pick(px: number, py: number, w: number, h: number): { x: number; y: number } | null {
    if (!this.hs) return null;
    const v = new THREE.Vector3((px / w) * 2 - 1, -(py / h) * 2 + 1, 0.5).unproject(this.camera);
    const o = this.camera.position;
    const d = v.sub(o).normalize();
    return rayGround({ x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, this.hs, WALL_DRAW);
  }

  /** Canvas position (CSS px) of a world point `lift` units above the ground (`ground`: a Gunner's drawnGround). */
  toScreen(x: number, y: number, lift: number, w: number, h: number, ground?: number | null): { x: number; y: number; on: boolean } {
    const v = new THREE.Vector3(x, (ground ?? this.ground(x, y)) + lift, y).project(this.camera);
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, on: v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 };
  }

  // ------------------------------------------------------------------ events
  /** The server's `spawn` event: the Gunner's next frame starts fresh on its spot (FD4). */
  spawned(id: string) { const a = this.actors.get(id); if (a) a.snap = true; }

  /** A shot: the shooter's attack clip and the gun's own muzzle effect at its muzzle anchor (after this frame's pose);
   *  x, y: where the server fired it from, so its balls can be drawn leaving the muzzle (AD8). */
  shot(pid: string, now: number, x?: number, y?: number) {
    const a = this.actors.get(pid);
    if (!a) return;
    a.g.pulse("attack", now);
    a.g.muzzle();
    if (x !== undefined && y !== undefined && this.launches.length < 16) this.launches.push({ pid, x, y, flashes: a.g.flashes });
  }

  hit(pid: string, now: number) { this.actors.get(pid)?.g.pulse("hit", now); }

  /** A shot passed through a protected Gunner: a small pooled spark at their chest. */
  blocked(x: number, y: number) { this.props.spark(x, y, this.ground(x, y)); }

  /** An explosion: pooled fire, smoke and sparks, and a scorch mark that fades. */
  boom(x: number, y: number, r: number, now: number) {
    const gy = this.ground(x, y);
    this.props.blast(x, y, gy, r, now);
    this.props.mark(x, y, gy, r * 0.4);
  }

  puff(x: number, y: number) { this.props.puff(x, y, this.ground(x, y)); }

  splat(x: number, y: number, r: number, now: number) { this.props.splat(x, y, this.ground(x, y), r, now); }

  // ------------------------------------------------------------------ the frame
  draw(now: number, dt: number, players: PlayerDraw[], g: any) {
    if (!this.hs || !this.st || this.arenaState !== "ready") return; // no fallback shapes: the HUD says loading
    this.grace.begin();
    if (this.art) {
      for (const p of players) {
        let a = this.actors.get(p.id);
        if (!a || a.tm !== p.tm) {
          a?.g.dispose();
          a = { g: new Gunner(this.art, p.tm, this.metres), tm: p.tm, seen: 0, gz: null, st: false, rel: 0, feet: 0, snap: false };
          this.actors.set(p.id, a);
        }
        const back = now - a.seen > 250; // first seen, or back in sight
        if (back || (a.g.dead && !p.dead) || a.snap) a.gz = null; // respawned or back in sight: snap
        a.seen = now;
        a.g.root.visible = true;
        const st = !!this.layout && stairY(this.layout, p.x, p.y) !== null;
        const gz = (a.gz = easeGround(a.gz, this.ground(p.x, p.y), dt, p.jz > 0, st || a.st));
        a.st = st;
        if (p.dead) { // a body lies where it fell, no shield ring (d09785f7)
          a.feet = gunnerFeet(gz, 0);
          a.g.lie(dt, { x: p.x, y: p.y, z: a.feet, a: p.a }, back);
          continue;
        }
        if (p.rel !== undefined) a.rel = p.rel;
        const speed = p.moving ? RUN * (p.buffs?.includes("haste") ? 1.4 : 1) * (p.tar ? 0.5 : 1) * (p.cranking ? VOLLEY_SLOW : 1) : 0;
        const left = graceLeft(p.shield);
        a.feet = gunnerFeet(gz, p.jz);
        a.g.update(now, dt, { x: p.x, y: p.y, z: gunnerFeet(gz, p.jz), a: p.a, speed, rel: a.rel, air: p.jz > 0, input: !!p.input,
          cranking: !!p.cranking, shield: left > 0, shieldLeft: left, snap: a.snap });
        a.snap = false;
        if (left > 0) this.grace.put(p.x, gunnerFeet(gz, p.jz), p.y, graceFrac(p.shield)); // at the drawn feet
      }
      for (const [id, a] of this.actors) {
        if (a.seen === now) continue;
        a.g.root.visible = false; // out of sight (fog of war) or gone
        if (now - a.seen > 30000) { a.g.dispose(); this.actors.delete(id); }
      }
      // AD8: each shot's balls start at the muzzle flash its Gunner just made and ease onto the server's flight
      for (const l of this.launches) {
        const a = this.actors.get(l.pid);
        if (!a || a.g.flashes === l.flashes) continue;
        const m = a.g.muzzleAt;
        this.props.launch(l.x, l.y, m.x * UNITS_PER_M - l.x, m.y * UNITS_PER_M - (a.feet + GUN_Z), m.z * UNITS_PER_M - l.y, now);
      }
    }
    this.launches.length = 0;
    this.grace.end();
    this.props.update(now, dt, g, (x, y) => this.ground(x, y), players, (id) => this.drawnGround(id));
    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.dead = true;
    this.arenaToken++;
    for (const a of this.actors.values()) a.g.dispose();
    this.actors.clear();
    this.arenaView?.dispose();
    this.arenaView = null;
    this.grace.dispose();
    this.renderer.dispose();
  }
}

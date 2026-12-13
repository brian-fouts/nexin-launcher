// The 3D view: owns the renderer, camera, scene and every visual; the App feeds it snapshots and UI state.
import { levelRange } from "../game/rules";
import { eventsToPlay, pageHidden } from "./visibility";
import { barrelYaw } from "./laserAim";
import { Corpses } from "./corpses";
import { FlameJets, PuddleFires, type BurningSlick, type JetInput } from "./flame";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { blendRows, lerpAngle } from "../game/interp";
import type { GameConfig, GameEvent, GameMap, MonsterRow, ProjectileRow, Snapshot, TowerRow } from "../game/protocol";
import { STATUS } from "../game/protocol";
import { castleOnFire, castleStage, monsterScale } from "../game/rules";
import { buildCastle, type Castle } from "./castle";
import { loadArt } from "./art";
import { loadRealTrees } from "./realTrees";
import { FpsMeter } from "./fps";
import { Effects, OIL_GRAVITY, oilArc } from "./effects";
import { buildCharacter, buildTower, HealthBars, MonsterRenderer, type Character, type MonsterDraw, type TowerModel } from "./models";
import { Horde, ROSTER, modelUrl, type HordeDraw } from "./horde";
import { Particles, type FX } from "./particles";
import { buildScenery, type Scenery } from "./scenery";
import { softDot } from "./textures";
import { warmShaders } from "./warmShaders";

/** Models read better a bit larger than their collision size when the whole map is on screen. */
/** Models are drawn bigger than their rule-size footprints, so the game reads at a glance (owner, 2026-11-29). */
const TOWER_VISUAL = 1.35;
const MONSTER_VISUAL = 2.1; // owner: 50% bigger than the first build (1.4)

export type Selection = { kind: "tower" | "monster"; id: number } | null;
export type Ghost = { type: string; x: number; z: number; ok: boolean } | null;

export type FrameInput = {
  sample: { a: Snapshot; b: Snapshot; alpha: number } | null;
  /** The player's own character, predicted locally (null for watchers: they see the server's). */
  localPlayer: [number, number] | null;
  moving: boolean;
  selection: Selection;
  ghost: Ghost;
  /** The site the build menu is open for (shows the reach ring). */
  buildSite: [number, number] | null;
};

const STATUS_TINT: [number, string][] = [
  [STATUS.FROZEN, "#cdf3ff"], [STATUS.OILED, "#2a2420"], [STATUS.BURNING, "#ff7a2e"], [STATUS.PLAGUED, "#9fd84a"],
  [STATUS.CORRODED, "#c9ec4c"], [STATUS.CHILLED, "#8fc6ff"], [STATUS.SLOWED, "#a3e06a"],
];

/** The play area's share of the view (NDC): the bars sit outside the view (owner 2026-12-13), so the fit is
 *  symmetric, a small margin all round; the forest fills the rest, never a blank band. */
export const FIT_X = 0.95, FIT_Y = 0.92;

export class World {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 1, 4000);
  private sun = new THREE.DirectionalLight("#fff0d8", 2.7);
  private scenery!: Scenery;
  private castle!: Castle;
  private fx!: FX;
  private effects!: Effects;
  private monsterKinds = new Map<string, MonsterRenderer>();
  private hordes = new Map<string, Horde>(); // the monsters as characters (art package); the renderers above only until loaded
  private corpseKinds = new Map<string, MonsterRenderer>();
  private onVisible: () => void = () => {};
  private corpses = new Corpses();
  private jets = new FlameJets();
  private fires = new PuddleFires();
  private bodyFires = new PuddleFires(1400, 0.75); // burning monsters: small, a little see-through (owner: subtle)
  private jetsFiring: JetInput[] = [];
  private bars = new HealthBars();
  private towers = new Map<number, { model: TowerModel; level: number; type: string; weaponAims?: number[] }>();
  private character: Character | null = null;
  private nameTag: HTMLDivElement | null = null;
  private monsterState = new Map<number, { x: number; z: number; heading: number; phase: number; speed: number }>();
  private monsterPos = new Map<number, { x: number; y: number; z: number; scale: number; row: MonsterRow }>();
  private towerPos = new Map<number, TowerRow>();
  private selectionRing: THREE.Mesh;
  private rangeRing: THREE.Mesh;
  private reachRing: THREE.Mesh;
  private ghostRing: THREE.Mesh;
  private ghostModel: { type: string; model: TowerModel; ok: boolean | null } | null = null;
  private auras = new Map<number, THREE.Mesh>();
  private markRings: THREE.InstancedMesh;
  private map!: GameMap;
  private cfg!: GameConfig;
  private width = 1;
  private height = 1;
  private target = new THREE.Vector3();
  private fitDist = 500;
  private shake = 0;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private raf = 0;
  private input: () => FrameInput = () => ({ sample: null, localPlayer: null, moving: false, selection: null, ghost: null, buildSite: null });
  private stage = -1;
  private playerHeading = 0;
  private lastPlayer: [number, number] | null = null;

  private low: boolean;
  private slowFrames = 0;

  constructor(private readonly host: HTMLElement, private readonly overlay: HTMLElement, quality: "high" | "low" = "high") {
    this.low = quality === "low";
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.low, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(this.low ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    const ringMat = (color: string, opacity: number) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    const ring = (inner: number, outer: number, color: string, opacity: number) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96).rotateX(-Math.PI / 2), ringMat(color, opacity));
      m.renderOrder = 1;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    this.selectionRing = ring(0.86, 1, "#ffd76a", 0.95);
    this.rangeRing = ring(0.985, 1, "#ffffff", 0.7);
    this.reachRing = ring(0.94, 1, "#ffffff", 0.5);
    this.ghostRing = ring(0, 1, "#46e08a", 0.55);
    const rangeFill = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), ringMat("#ffffff", 0.07));
    rangeFill.position.y = -0.01;
    this.rangeRing.add(rangeFill);
    this.markRings = new THREE.InstancedMesh(new THREE.RingGeometry(2.6, 3.2, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 0.5), transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), 400);
    this.markRings.count = 0;
    this.markRings.frustumCulled = false;
    this.scene.add(this.markRings);
    window.addEventListener("resize", this.resize);
  }

  // ------------------------------------------------------------------------------------- setup
  setup(map: GameMap, cfg: GameConfig, withCharacter: boolean, playerName: string | null) {
    this.map = map;
    this.cfg = cfg;
    const scene = this.scene;
    scene.background = new THREE.Color("#a7c7dd");
    // Sky-tinted environment for reflections (water, metal).
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 top = vec3(0.35,0.55,0.85); vec3 hor = vec3(0.85,0.9,0.95); vec3 gnd = vec3(0.3,0.38,0.25); gl_FragColor = vec4(h > 0.0 ? mix(hor, top, pow(h, 0.6)) : mix(hor, gnd, pow(-h, 0.4)), 1.0); }",
    }));
    envScene.add(sky);
    scene.environment = pmrem.fromScene(envScene, 0.02).texture;
    scene.environmentIntensity = 0.55;

    scene.add(new THREE.HemisphereLight("#dcecff", "#4d6b3a", 1.15));
    this.sun.position.set(-140, 260, 160);
    this.sun.target.position.set(0, 0, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.low ? 1024 : 4096);
    const sc = this.sun.shadow.camera;
    sc.left = -230; sc.right = 230; sc.top = 230; sc.bottom = -230; sc.near = 50; sc.far = 700;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.5;
    scene.add(this.sun, this.sun.target);

    this.scenery = buildScenery(map, this.renderer.capabilities.getMaxAnisotropy());
    scene.add(this.scenery.group);
    const end = map.path.points[map.path.points.length - 1];
    const gateAngle = Math.atan2(-(end[0] - map.castle.x), -(end[1] - map.castle.z));
    this.castle = buildCastle(map.castle.x, map.castle.z, map.castle.r, gateAngle);
    scene.add(this.castle.group);
    // Open-source trees and castle (owner): swap them in once loaded; the hand-built ones stay if loading fails.
    // Realistic trees (realTrees.ts); the Kenney trees are only the fallback if they can't load.
    let realTrees = false;
    loadRealTrees().then((t) => { realTrees = true; this.scenery.useTreeModels(t, true); void warmShaders(this.renderer, scene, this.camera); })
      .catch((e) => console.warn("realistic trees not loaded", e));
    loadArt().then((art) => {
      if (!realTrees) this.scenery.useTreeModels(art.trees);
      const old = this.castle;
      const next = buildCastle(map.castle.x, map.castle.z, map.castle.r, gateAngle, art.castle);
      next.setStage(old.stage);
      next.setBurning(old.burning);
      scene.remove(old.group);
      scene.add(next.group);
      this.castle = next;
      void warmShaders(this.renderer, scene, this.camera);
    }).catch((e) => console.warn("art not loaded; keeping the built-in trees and castle", e));
    const sprite = softDot();
    this.fx = { glow: new Particles(5000, sprite, true), smoke: new Particles(2500, sprite, false) };
    // back on the tab: clear whatever was in flight when it was hidden, so it doesn't all go off at once
    this.onVisible = () => { if (!pageHidden()) { this.fx.glow.clear(); this.fx.smoke.clear(); } };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisible);
    scene.add(this.fx.glow.points, this.fx.smoke.points);
    this.effects = new Effects(this.fx, this.overlay);
    this.effects.ground = (x, z) => this.scenery.heightAt(x, z);
    for (const kind of Object.keys(cfg.monsters)) {
      const r = new MonsterRenderer(kind);
      this.monsterKinds.set(kind, r);
      scene.add(r.group);
      const dead = new MonsterRenderer(kind, 400, true);
      this.corpseKinds.set(kind, dead);
      scene.add(dead.group);
      const who = ROSTER[kind];
      if (who) { // owner: real characters, not the old monster models (private art: absent in local dev)
        const h = new Horde(kind);
        this.hordes.set(kind, h);
        scene.add(h.group);
        h.load(modelUrl(who.model)).then(() => { scene.remove(r.group); scene.remove(dead.group); })
          .catch((e) => console.warn(`no ${who.model} model; ${kind} keeps the built-in look`, e));
      }
    }
    scene.add(this.effects.group, this.bars.group, this.jets.group, this.fires.mesh, this.bodyFires.mesh);
    if (withCharacter) {
      this.character = buildCharacter(cfg.character.color);
      this.character.root.scale.setScalar(2.4);
      scene.add(this.character.root);
      if (playerName) {
        this.nameTag = document.createElement("div");
        this.nameTag.className = "nametag";
        this.nameTag.textContent = playerName;
        this.overlay.appendChild(this.nameTag);
      }
    }
    this.resize();
    void warmShaders(this.renderer, scene, this.camera);
  }

  start(input: () => FrameInput) {
    this.input = input;
    this.fpsEl = document.createElement("div");
    this.fpsEl.className = "fps";
    this.overlay.appendChild(this.fpsEl);
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisible);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ------------------------------------------------------------------------------------ camera
  private resize = () => {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx?.glow.setViewportHeight(h);
    this.fx?.smoke.setViewportHeight(h);
    if (this.map) this.fitDist = this.computeFit();
  };

  private static readonly PITCH = THREE.MathUtils.degToRad(54);

  private placeCamera(dist: number, tx: number, tz: number) {
    const p = World.PITCH;
    this.camera.position.set(tx, Math.sin(p) * dist, tz + Math.cos(p) * dist);
    this.camera.lookAt(tx, 0, tz);
    this.camera.updateMatrixWorld();
  }

  /**
   * Default view: frame the play area (the road, the monster gate and the castle) so it fills ~90% of the screen
   * (owner, 2026-11-29). The forest around it is still there when you zoom out.
   */
  private computeFit(): number {
    const pts = this.map.path.points;
    const hw = this.map.path.halfWidth + 4;
    let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, z] of pts) {
      minX = Math.min(minX, x - hw);
      maxX = Math.max(maxX, x + hw);
      minZ = Math.min(minZ, z - hw);
      maxZ = Math.max(maxZ, z + hw);
    }
    const c = this.map.castle;
    minZ = Math.min(minZ, this.map.spawn.z - 8);
    maxZ = Math.max(maxZ, c.z + c.r * 0.6);
    const corners = [
      new THREE.Vector3(minX, 0, minZ), new THREE.Vector3(maxX, 0, minZ),
      new THREE.Vector3(minX, 0, maxZ), new THREE.Vector3(maxX, 0, maxZ),
    ];
    const cx = (minX + maxX) / 2;
    let cz = (minZ + maxZ) / 2;
    const v = new THREE.Vector3();
    // Find the closest distance that fits, centring the area in the view (the view is the space between the bars).
    let best = 3000;
    for (let pass = 0; pass < 2; pass++) {
      let lo = 30;
      let hi = 3000;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        this.placeCamera(mid, cx, cz);
        const fits = corners.every((p) => {
          v.copy(p).project(this.camera);
          return Math.abs(v.x) <= FIT_X && v.y <= FIT_Y && v.y >= -FIT_Y; // the HUD bars are outside the view now
        });
        if (fits) hi = mid;
        else lo = mid;
      }
      best = hi;
      this.placeCamera(best, cx, cz);
      const top = v.copy(corners[0]).project(this.camera).y;
      const bottom = v.copy(corners[2]).project(this.camera).y;
      const mid = (top + bottom) / 2;
      cz -= mid * (maxZ - minZ) * 0.5; // area sits high on screen: aim further north, then fit again
    }
    this.target.set(cx, 0, cz);
    return best;
  }

  /** Ground point under the cursor. */
  groundAt(clientX: number, clientY: number): [number, number] | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit) ? [hit.x, hit.z] : null;
  }

  /**
   * Tower or monster under the cursor (towers first). A tower is hit on its model, not just at its base (owner: towers
   * couldn't be clicked up close, where a click on a tower's body lands on the ground behind it); the player's own
   * character is never in the way: it isn't selectable, so it isn't tested.
   */
  pick(clientX: number, clientY: number): Selection {
    const onModel = this.towerUnder(clientX, clientY);
    if (onModel !== null) return { kind: "tower", id: onModel };
    const g = this.groundAt(clientX, clientY);
    if (!g) return null;
    let best: Selection = null;
    let bestD = Infinity;
    for (const [id, row] of this.towerPos) {
      const r = this.cfg.towers[row[1]]?.radius ?? 5;
      const d = Math.hypot(row[2] - g[0], row[3] - g[1]);
      if (d < r + 1.5 && d < bestD) {
        best = { kind: "tower", id };
        bestD = d;
      }
    }
    if (best) return best;
    // Monsters: nearest on screen to the cursor, within the body's size.
    for (const [id, m] of this.monsterPos) {
      const d = this.screenDist(m.x, m.y + 2.2 * m.scale, m.z, clientX, clientY);
      if (d < 30 * m.scale && d < bestD) {
        best = { kind: "monster", id };
        bestD = d;
      }
    }
    return best;
  }

  /** The tower whose model is under the cursor (nearest first), or null. */
  private towerUnder(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const roots = new Map<THREE.Object3D, number>();
    for (const [id, t] of this.towers) roots.set(t.model.root, id);
    return towerOfHit(ray.intersectObjects([...roots.keys()], true).map((h) => h.object), roots);
  }

  private screenDist(x: number, y: number, z: number, cx: number, cy: number) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return Math.hypot((v.x * 0.5 + 0.5) * rect.width + rect.left - cx, (-v.y * 0.5 + 0.5) * rect.height + rect.top - cy);
  }

  /** Screen position of a world point (for HUD anchoring). */
  toScreen(x: number, y: number, z: number): [number, number] {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return [(v.x * 0.5 + 0.5) * this.width, (-v.y * 0.5 + 0.5) * this.height];
  }

  monsterAt(id: number) {
    return this.monsterPos.get(id) ?? null;
  }

  // ----------------------------------------------------------------------------------- events
  onSnapshot(snap: Snapshot) {
    for (const row of snap.towers) this.towerPos.set(row[0], row);
    const ids = new Set(snap.towers.map((r) => r[0]));
    for (const id of [...this.towerPos.keys()]) if (!ids.has(id)) this.towerPos.delete(id);
    for (const ev of eventsToPlay(snap.events, pageHidden())) this.event(ev, snap); // none piled up while hidden
    const stage = castleStage(snap.lives, this.cfg.rules.startingLives);
    if (stage !== this.stage) {
      this.castle.setStage(stage);
      this.stage = stage;
    }
    const onFire = castleOnFire(snap.lives);
    if (onFire !== this.castle.burning) this.castle.setBurning(onFire);
  }

  private monsterPoint(id: number, snap: Snapshot): THREE.Vector3 | null {
    const m = this.monsterPos.get(id);
    if (m) return new THREE.Vector3(m.x, m.y + 2.2 * m.scale, m.z);
    const row = snap.monsters.find((r) => r[0] === id);
    return row ? new THREE.Vector3(row[1], 2.2 + this.scenery.heightAt(row[1], row[2]), row[2]) : null;
  }

  /** Where (x, z) is across the screen, -1 (left edge) .. 1 (right), for stereo panning. */
  screenPan(x: number, z: number): number {
    const v = new THREE.Vector3(x, 0, z).project(this.camera);
    return Math.max(-1, Math.min(1, v.x));
  }

  castlePan(): number {
    return this.screenPan(this.map.castle.x, this.map.castle.z);
  }

  /** Where a tower's shot comes from: weapon `w`'s barrel on a multi-weapon tower. */
  private muzzle(id: number, w = 0): THREE.Vector3 | null {
    const t = this.towers.get(id);
    return t ? (t.model.muzzles[w] ?? t.model.muzzle).getWorldPosition(new THREE.Vector3()) : null;
  }

  private event(ev: GameEvent, snap: Snapshot) {
    const fx = this.fx;
    switch (ev[0]) {
      case "shot": {
        const from = this.muzzle(ev[1] as number, (ev[3] as number) ?? 0);
        const to = this.monsterPoint(ev[2] as number, snap);
        if (from && to) this.effects.tracer(from, to);
        break;
      }
      case "mark": { // the radar tower marked monsters: ping + lock-on lines
        const tw = this.towerPos.get(ev[1] as number);
        if (!tw) break;
        const pts = ((ev[2] as number[]) ?? []).map((id) => this.monsterPoint(id, snap)).filter((p): p is THREE.Vector3 => !!p);
        const [x, z] = [tw[2], tw[3]];
        this.effects.ping(x, this.scenery.heightAt(x, z), z, (ev[3] as number) ?? 40, pts);
        break;
      }
      case "chain": {
        const from = this.muzzle(ev[1] as number, (ev[4] as number) ?? 0);
        const pts = (ev[3] as [number, number][]).map(([x, z]) => new THREE.Vector3(x, 2.4 + this.scenery.heightAt(x, z), z));
        if (from) this.effects.lightning([from, ...pts]);
        break;
      }
      case "blaze": { // an oil slick catches fire
        const row = snap.puddles.find((p) => p[0] === ev[1]);
        if (row) this.fx.glow.emit({ x: row[1], y: this.scenery.heightAt(row[1], row[2]) + 1, z: row[2], vy: 10, life: 0.8,
          size: 4, endSize: 1, color: "#ffe27a", endColor: "#ff2a08", spread: row[3] * 0.6, count: 40 });
        break;
      }
      case "boom":
        this.effects.blast(ev[1] as number, ev[2] as number, ev[3] as number);
        break;
      case "kill": {
        const [x, z, gold] = [ev[2] as number, ev[3] as number, ev[4] as number];
        const y = this.scenery.heightAt(x, z);
        const body = this.monsterPos.get(ev[1] as number);
        const horde = body ? this.hordes.get(this.cfg.monsters[body.row[7]] ? body.row[7] : "grunt") : undefined;
        if (horde?.ready) horde.kill(ev[1] as number); // it dies where it stands (its own death clip)
        else if (body) {
          const kind = this.cfg.monsters[body.row[7]] ? body.row[7] : "grunt";
          this.corpses.add({ kind, x: body.x, y: body.y, z: body.z, heading: this.monsterState.get(ev[1] as number)?.heading ?? 0,
            scale: body.scale, color: new THREE.Color(this.cfg.monsters[kind]?.color ?? "#7d4fd0"), born: this.elapsed });
        }
        fx.smoke.emit({ x, y: y + 2, z, life: 0.9, size: 3, endSize: 6, color: "#6b4fa0", endColor: "#c9b8e8", alpha: 0.7, spread: 4, count: 8, drag: 2 });
        fx.glow.emit({ x, y: y + 2, z, life: 0.5, size: 1.2, endSize: 0.2, color: "#f7d36b", spread: 8, count: 6, gravity: 10, vy: 6 });
        this.effects.popup(`+${gold}`, x, y + 6, z, "gold");
        break;
      }
      case "frost": {
        const [x, z, r] = [ev[1] as number, ev[2] as number, ev[3] as number];
        const y = this.scenery.heightAt(x, z);
        fx.glow.emit({ x, y: y + 2, z, life: 0.55, size: 2.6, endSize: 0.4, color: "#e6fbff", endColor: "#6fd6ff", spread: r * 1.4, count: 22, vy: 2 });
        fx.smoke.emit({ x, y: y + 1, z, life: 0.9, size: 3, endSize: 7, color: "#cfefff", endColor: "#ffffff", alpha: 0.45, spread: r * 0.7, count: 8, drag: 2 });
        break;
      }
      case "shatter": { // level 10 ice: a frozen monster bursts into shards that hurt everything near it
        const [x, z, r] = [ev[1] as number, ev[2] as number, ev[3] as number];
        const y = this.scenery.heightAt(x, z);
        fx.glow.emit({ x, y: y + 3, z, life: 0.8, size: 2.2, endSize: 0.3, color: "#ffffff", endColor: "#5fc8ff", spread: 4, count: 36, vy: 16, gravity: 30 });
        fx.glow.emit({ x, y: y + 2, z, life: 0.45, size: 3.5, endSize: 0.5, color: "#e6fbff", endColor: "#6fd6ff", spread: r * 1.6, count: 22 });
        // A big cold mist cloud bursting out from the monster and rolling outward.
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
          const v = r * (1.4 + Math.random() * 0.8);
          fx.smoke.emit({ x, y: y + 1.5, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 1 + Math.random() * 2,
            life: 1.4 + Math.random() * 0.5, size: 5, endSize: r * 0.75, color: "#e8f8ff", endColor: "#ffffff", alpha: 0.6, drag: 2.2 });
        }
        fx.smoke.emit({ x, y: y + 2, z, life: 1.6, size: r * 0.6, endSize: r * 1.5, color: "#dff4ff", endColor: "#ffffff", alpha: 0.55, spread: 2, count: 4, vy: 3, drag: 1.5 });
        this.shake = Math.max(this.shake, 0.25);
        break;
      }
      case "miss": {
        const [x, z] = [ev[2] as number, ev[3] as number];
        if (Math.random() < 0.35) this.effects.popup("miss", x, this.scenery.heightAt(x, z) + 5, z, "miss"); // not every one: it's a hail
        break;
      }
      case "leak":
        this.castle.hit();
        this.shake = 0.6;
        break;
      case "built":
      case "sold": {
        const row = ev[0] === "built" ? this.towerPos.get(ev[1] as number) : null;
        const x = row ? row[2] : (ev[2] as number);
        const z = row ? row[3] : (ev[3] as number);
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          fx.smoke.emit({ x: x + Math.cos(a) * 4, y: 0.6, z: z + Math.sin(a) * 4, vx: Math.cos(a) * 6, vz: Math.sin(a) * 6, vy: 1.5,
            life: 0.9, size: 2.4, endSize: 5, color: "#b9a98c", alpha: 0.6, drag: 3 });
        }
        if (ev[0] === "sold") this.effects.popup(`+${ev[4]}`, x, 8, z, "gold");
        break;
      }
      case "upgraded": {
        const row = this.towerPos.get(ev[1] as number);
        if (row) {
          fx.glow.emit({ x: row[2], y: 3, z: row[3], vy: 10, spread: 4, life: 0.9, size: 1.6, endSize: 0.3, color: "#ffe17a", count: 30, drag: 1 });
          this.effects.popup(`Level ${ev[2]}`, row[2], 12, row[3], "level");
        }
        break;
      }
      case "lob": { // oil (owner): shoots up out of the pump/refinery high into the air and rains down on the target
        const from = this.muzzle(ev[1] as number, (ev[4] as number) ?? 0);
        const x = ev[2] as number;
        const z = ev[3] as number;
        if (from) {
          const arc = oilArc(from, x, this.scenery.heightAt(x, z), z);
          for (let i = 0; i < 14; i++) {
            fx.smoke.emit({ x: from.x, y: from.y, z: from.z, vx: arc.vx, vz: arc.vz, vy: arc.vy, gravity: OIL_GRAVITY,
              life: arc.time, size: 1.2 + Math.random() * 0.6, endSize: 1.8, color: "#1c1714", alpha: 0.95, spread: 1.2 });
          }
          for (let i = 0; i < 6; i++) { // a gush at the well that falls back around it
            fx.smoke.emit({ x: from.x, y: from.y, z: from.z, vx: (Math.random() - 0.5) * 6, vz: (Math.random() - 0.5) * 6,
              vy: 12 + Math.random() * 8, gravity: OIL_GRAVITY, life: 1.0, size: 1.0, endSize: 1.4, color: "#2a221c", alpha: 0.9 });
          }
        }
        break;
      }
      case "hit": {
        const p = this.monsterPoint(ev[2] as number, snap);
        if (!p) break;
        if (ev[1] === "plague") {
          // owner: the rat reaches its target and bursts into a green cloud of particles that lingers and drifts up
          fx.smoke.emit({ x: p.x, y: p.y, z: p.z, life: 1.6, size: 2.2, endSize: 6, color: "#5cbf2e", alpha: 0.75,
            spread: 7, count: 26, vy: 3, gravity: -2, drag: 1.5 });
          fx.glow.emit({ x: p.x, y: p.y, z: p.z, life: 0.8, size: 1.2, endSize: 0.3, color: "#a6f05a", spread: 8, count: 14,
            gravity: 6 });
          break;
        }
        const color = { slime: "#86e04a", ice: "#c6f4ff" }[ev[1] as string] ?? "#ffffff";
        (ev[1] === "slime" ? fx.smoke : fx.glow).emit({ x: p.x, y: p.y, z: p.z, life: 0.45, size: 1.4, endSize: 0.4, color, spread: 6, count: 8, gravity: 12 });
        break;
      }
      case "freeze": {
        const p = this.monsterPoint(ev[1] as number, snap);
        if (p) fx.glow.emit({ x: p.x, y: p.y, z: p.z, life: 0.6, size: 1.8, endSize: 0.3, color: "#d9f7ff", spread: 9, count: 22 });
        break;
      }
      case "spread": {
        const a = this.monsterPoint(ev[1] as number, snap);
        const b = this.monsterPoint(ev[2] as number, snap);
        if (a && b) {
          for (let i = 0; i <= 8; i++) {
            const p = a.clone().lerp(b, i / 8);
            fx.glow.emit({ x: p.x, y: p.y + Math.sin((i / 8) * Math.PI) * 2, z: p.z, life: 0.5, size: 1.3, endSize: 0.3, color: "#a6e04f", spread: 0.6 });
          }
        }
        break;
      }
      default:
        break;
    }
  }

  // ------------------------------------------------------------------------------------ frame
  private fpsMeter = new FpsMeter();
  private fpsEl: HTMLDivElement | null = null;

  private frame() {
    const realDt = Math.min(0.25, this.clock.getDelta());
    const dt = Math.min(0.05, realDt);
    this.elapsed += dt;
    const t = this.elapsed;
    const input = this.input();
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sx = (Math.random() - 0.5) * this.shake * 2.5;
    const sz = (Math.random() - 0.5) * this.shake * 2.5;
    this.placeCamera(this.fitDist, this.target.x + sx, this.target.z + sz); // fixed: the whole map fits (owner: no zoom/pan)

    this.scenery.update(t);
    if (input.sample) this.drawState(input, dt, t);
    this.castle.update(t, dt, this.fx);
    this.fx.glow.update(dt);
    this.fx.smoke.update(dt);
    this.effects.update(t, this.camera, this.width, this.height);
    if (this.low) this.renderer.render(this.scene, this.camera);
    else this.composer.render();
    if (this.fpsMeter.tick(performance.now() / 1000) && this.fpsEl) this.fpsEl.textContent = `${this.fpsMeter.fps} fps`;
    this.adapt(dt);
  }

  /** Slow machine: drop to pixel ratio 1, then switch bloom off. */
  private adapt(dt: number) {
    if (this.low) return;
    this.slowFrames = dt > 1 / 28 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames < 90) return;
    this.slowFrames = 0;
    if (this.renderer.getPixelRatio() > 1) {
      this.renderer.setPixelRatio(1);
      this.resize();
    } else {
      this.low = true;
    }
  }

  private drawState(input: FrameInput, dt: number, t: number) {
    const { a, b, alpha } = input.sample!;
    const heightAt = this.scenery.heightAt;

    // Towers.
    const towerRows = blendRows<TowerRow>(a.towers, b.towers, 1, 2, 3);
    const aAims = new Map(a.towers.map((r) => [r[0], r[5]]));
    for (const [id, entry] of this.towers) {
      if (!towerRows.has(id)) {
        this.scene.remove(entry.model.root);
        this.towers.delete(id);
        const aura = this.auras.get(id);
        if (aura) {
          this.scene.remove(aura);
          this.auras.delete(id);
        }
      }
    }
    const beacons: THREE.Mesh[] = [];
    this.jetsFiring = [];
    const laserBeams: { id: number; from: THREE.Vector3; to: THREE.Vector3; hits?: THREE.Vector3[]; level?: number }[] = [];
    for (const [id, { row }] of towerRows) {
      let entry = this.towers.get(id);
      if (!entry) {
        const conf = this.cfg.towers[row[1]];
        entry = { model: buildTower(row[1], conf?.color ?? "#888"), level: 0, type: row[1] };
        entry.model.root.position.set(row[2], 0, row[3]);
        entry.model.root.scale.setScalar(TOWER_VISUAL);
        this.scene.add(entry.model.root);
        this.towers.set(id, entry);
        if (row[1] === "beacon") {
          const aura = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 96).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.5), transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
          aura.position.set(row[2], 0.1, row[3]);
          this.scene.add(aura);
          this.auras.set(id, aura);
        }
      }
      if (entry.level !== row[4]) {
        entry.model.setLevel(row[4]);
        entry.level = row[4];
      }
      const aim = lerpAngle(aAims.get(id) ?? row[5], row[5], alpha);
      if (entry.model.turns) entry.model.head.rotation.y = -aim; // the oil pump/refinery stands still
      // Multi-weapon towers: each weapon turns toward its own target (smoothly).
      const targets = row[10];
      if (targets && targets.length > 1) {
        const cur = entry.weaponAims ?? [...targets];
        entry.weaponAims = targets.map((a, i) => lerpAngle(cur[i] ?? a, a, 0.25));
        entry.model.aimWeapons(entry.weaponAims, aim);
      } else if (entry.weaponAims) {
        entry.weaponAims = undefined;
        entry.model.aimWeapons(null, aim);
      }
      const firing = row[6] === 1;
      entry.model.animate(t, firing);
      const aura = this.auras.get(id);
      if (aura) {
        const r = this.rangeOf(row);
        aura.scale.setScalar(r * (1 + Math.sin(t * 2) * 0.01));
        beacons.push(aura);
      }
      if (firing && row[1] === "flamethrower") this.flame(entry.model, aim, row, entry.weaponAims);
      if (firing && row[1] === "marker" && Math.random() < 0.3) {
        const m = entry.model.muzzle.getWorldPosition(new THREE.Vector3());
        this.fx.glow.emit({ x: m.x, y: m.y, z: m.z, life: 0.3, size: 1.2, endSize: 0.2, color: "#ff5a6a", spread: 2 });
      }
    }
    for (const [id, targets, reach] of b.beams) {
      // Level 5+ lasers pierce: the beam runs through every monster it hits (to its full range at level 10).
      const hits = targets.map((t) => this.monsterPos.get(t)).filter((p) => p !== undefined)
        .map((p) => new THREE.Vector3(p.x, p.y + 2.2 * p.scale, p.z));
      // owner: "the tower must rotate its barrel to be perfectly parallel with the beam": the barrel faces the first
      // monster it hits, as drawn this frame (not the server's smoothed aim), then the beam leaves its muzzle level
      const entry = this.towers.get(id), tw = b.towers.find((r) => r[0] === id);
      if (entry && tw && hits.length && entry.model.turns && !entry.weaponAims) {
        entry.model.head.rotation.y = barrelYaw(tw[2], tw[3], hits[0].x, hits[0].z);
        entry.model.root.updateMatrixWorld(true);
      }
      const from = this.muzzle(id);
      if (!from || hits.length === 0) continue;
      for (const h of hits) h.y = from.y; // level with the barrel
      let to = hits[hits.length - 1];
      if (reach) {
        const tw = b.towers.find((r) => r[0] === id);
        const dir = new THREE.Vector3(hits[0].x - from.x, 0, hits[0].z - from.z).normalize();
        if (tw) to = new THREE.Vector3(tw[2] + dir.x * reach, hits[0].y, tw[3] + dir.z * reach);
      }
      laserBeams.push({ id, from, to, hits, level: b.towers.find((r) => r[0] === id)?.[4] ?? 1 });
    }

    // Monsters.
    const rows = blendRows<MonsterRow>(a.monsters, b.monsters, alpha);
    const draws = new Map<string, MonsterDraw[]>();
    const hordeDraws = new Map<string, HordeDraw[]>();
    const bars: [number, number, number, number, number][] = [];
    const marks: THREE.Vector3[] = [];
    const burningBodies: BurningSlick[] = [];
    const grunt = this.cfg.monsters.grunt ?? Object.values(this.cfg.monsters)[0];
    this.monsterPos.clear();
    for (const [id, { row, x, z }] of rows) {
      let st = this.monsterState.get(id);
      if (!st) {
        st = { x, z, heading: 0, phase: (id * 1.7) % 6.28, speed: 0 };
        this.monsterState.set(id, st);
      }
      const dx = x - st.x;
      const dz = z - st.z;
      if (dx * dx + dz * dz > 0.0004) st.heading = lerpAngle(st.heading, Math.atan2(dz, dx), Math.min(1, dt * 10));
      if (dt > 0) st.speed += (Math.hypot(dx, dz) / dt - st.speed) * Math.min(1, dt * 6); // smoothed ground speed
      st.x = x;
      st.z = z;
      const status = row[5];
      const kind = this.cfg.monsters[row[7]] ? row[7] : "grunt";
      const mc = this.cfg.monsters[kind] ?? grunt;
      const scale = monsterScale(row[4], grunt.health) * MONSTER_VISUAL * (mc.radius / grunt.radius);
      const color = new THREE.Color(mc.color);
      for (const [bit, tint] of STATUS_TINT) {
        if (status & bit) {
          color.lerp(new THREE.Color(tint), bit === STATUS.FROZEN || bit === STATUS.OILED ? 0.8 : 0.55);
          break;
        }
      }
      const y = heightAt(x, z);
      const list = draws.get(kind) ?? [];
      draws.set(kind, list);
      list.push({ x, y, z, heading: st.heading, scale, phase: st.phase, color, frozen: (status & STATUS.FROZEN) !== 0 });
      const hl = hordeDraws.get(kind) ?? [];
      hordeDraws.set(kind, hl);
      const tinted = STATUS_TINT.find(([bit]) => status & bit);
      hl.push({ id, x, y, z, heading: st.heading, scale, speed: st.speed, frozen: (status & STATUS.FROZEN) !== 0,
        tint: tinted ? new THREE.Color(tinted[1]) : null });
      this.monsterPos.set(id, { x, y, z, scale, row });
      const selected = input.selection?.kind === "monster" && input.selection.id === id;
      if (row[3] < row[4] || selected) bars.push([x, y + 4.6 * scale, z, Math.max(0, row[3] / row[4]), 4.2 * Math.sqrt(mc.radius / grunt.radius)]);
      if (status & STATUS.MARKED) marks.push(new THREE.Vector3(x, y + 0.15, z));
      if (status & STATUS.BURNING) { // owner: burning monsters look like they're burning (subtle: two small flames)
        burningBodies.push({ id, x, y: y + 2.4 * scale, z, r: 1.5 * scale, tall: 4.2 * scale, tongues: 3 });
        if (Math.random() < dt * 3) {
          this.fx.smoke.emit({ x, y: y + 4 * scale, z, vy: 3, life: 0.9, size: 1.2, endSize: 3, color: "#3b3532", alpha: 0.3, spread: 0.6 });
        }
      }
      if (status & STATUS.PLAGUED && Math.random() < dt * 6) {
        this.fx.smoke.emit({ x, y: y + 3 * scale, z, vy: 2, life: 1, size: 1.6, endSize: 3, color: "#8ccf3a", alpha: 0.5, spread: 0.8 });
      }
      if (status & STATUS.CORRODED && Math.random() < dt * 5) {
        this.fx.smoke.emit({ x, y: y + 1, z, life: 0.6, size: 1, endSize: 0.5, color: "#9be04a", alpha: 0.8, spread: 1, gravity: 6 });
      }
    }
    this.bodyFires.update(burningBodies, t);
    for (const id of [...this.monsterState.keys()]) if (!rows.has(id)) this.monsterState.delete(id);
    for (const [kind, r] of this.monsterKinds) {
      const h = this.hordes.get(kind);
      if (h?.ready) h.update(hordeDraws.get(kind) ?? [], dt);
      else r.update(draws.get(kind) ?? [], t);
    }
    const dead = this.corpses.draws(this.elapsed);
    for (const [kind, r] of this.corpseKinds) r.update(dead.get(kind) ?? [], t);
    this.bars.update(bars, this.camera);
    this.jets.update(this.jetsFiring, t, dt);
    const mm = new THREE.Matrix4();
    marks.forEach((p, i) => {
      mm.makeRotationY(t * 2).setPosition(p);
      this.markRings.setMatrixAt(i, mm);
    });
    this.markRings.count = marks.length;
    this.markRings.instanceMatrix.needsUpdate = true;

    // Projectiles, puddles, beams.
    this.effects.setProjectiles(blendRows<ProjectileRow>(a.projectiles, b.projectiles, alpha, 2, 3), dt);
    this.effects.setPuddles(b.puddles);
    const slicks: BurningSlick[] = [];
    for (const [id, x, z, r, , burning] of b.puddles) { // burning oil slicks: tongues of flame all over, a few embers, smoke
      if (!burning) continue;
      const y = this.scenery.heightAt(x, z);
      slicks.push({ id, x, y, z, r });
      if (Math.random() < dt * r * 0.4) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * r * 0.7;
        this.fx.glow.emit({ x: x + Math.cos(a) * d, y: y + 2, z: z + Math.sin(a) * d, vy: 8 + Math.random() * 4, life: 0.9,
          size: 0.7, endSize: 0.2, color: "#ffb347", endColor: "#ff3a0a", spread: 1.2 });
      }
      if (Math.random() < dt * 4) {
        this.fx.smoke.emit({ x: x + (Math.random() - 0.5) * r, y: y + 5, z: z + (Math.random() - 0.5) * r,
          vy: 5, life: 1.8, size: 4, endSize: 11, color: "#2f2a27", alpha: 0.4 });
      }
    }
    this.fires.update(slicks, t);
    this.effects.setBeams(laserBeams, t);

    // Character.
    if (this.character) {
      const p = input.localPlayer ?? (() => {
        const pa = a.player;
        const pb = b.player;
        return [pa[0] + (pb[0] - pa[0]) * alpha, pa[1] + (pb[1] - pa[1]) * alpha] as [number, number];
      })();
      let moving = input.moving;
      if (this.lastPlayer) {
        const dx = p[0] - this.lastPlayer[0];
        const dz = p[1] - this.lastPlayer[1];
        const sp = Math.hypot(dx, dz);
        if (sp > 0.01) this.playerHeading = lerpAngle(this.playerHeading, Math.atan2(dz, dx), Math.min(1, dt * 14));
        if (!input.localPlayer) moving = sp / Math.max(dt, 1e-3) > 3;
      }
      this.lastPlayer = [p[0], p[1]];
      const y = heightAt(p[0], p[1]);
      this.character.root.position.set(p[0], y, p[1]);
      this.character.animate(t, moving && !b.paused, this.playerHeading);
      if (this.nameTag) {
        const [sx, sy] = this.toScreen(p[0], y + 7.5, p[1]);
        this.nameTag.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      }
    }

    // Selection, ranges, ghost.
    this.selectionRing.visible = false;
    this.rangeRing.visible = false;
    this.tintRange("#ffffff");
    if (input.selection?.kind === "tower") {
      const row = this.towerPos.get(input.selection.id);
      if (row) {
        const r = this.cfg.towers[row[1]]?.radius ?? 5;
        this.selectionRing.visible = true;
        this.selectionRing.position.set(row[2], 0.12, row[3]);
        this.selectionRing.scale.setScalar(r + 0.8 + Math.sin(t * 4) * 0.15);
        this.rangeRing.visible = true;
        this.rangeRing.position.set(row[2], 0.1, row[3]);
        this.rangeRing.scale.setScalar(this.rangeOf(row));
      }
    } else if (input.selection?.kind === "monster") {
      const m = this.monsterPos.get(input.selection.id);
      if (m) {
        this.selectionRing.visible = true;
        this.selectionRing.position.set(m.x, m.y + 0.12, m.z);
        this.selectionRing.scale.setScalar(3.4 * m.scale);
      }
    }
    this.reachRing.visible = !!input.buildSite && !!this.character;
    if (this.reachRing.visible && this.character) {
      const reach = this.cfg.character.radius + (Object.values(this.cfg.towers)[0]?.radius ?? 5);
      this.reachRing.position.set(this.character.root.position.x, 0.1, this.character.root.position.z);
      this.reachRing.scale.setScalar(reach);
    }
    const g = input.ghost;
    this.ghostRing.visible = !!g;
    if (g) {
      const conf = this.cfg.towers[g.type];
      const r = conf?.radius ?? 5;
      (this.ghostRing.material as THREE.MeshBasicMaterial).color.set(g.ok ? "#46e08a" : "#ff5a5a");
      this.ghostRing.position.set(g.x, 0.14, g.z);
      this.ghostRing.scale.setScalar(r);
      if (!this.ghostModel || this.ghostModel.type !== g.type) {
        if (this.ghostModel) this.scene.remove(this.ghostModel.model.root);
        const model = buildTower(g.type, conf?.color ?? "#888");
        model.root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = false;
            mesh.material = (mesh.material as THREE.Material).clone();
            (mesh.material as THREE.Material).transparent = true;
            (mesh.material as THREE.Material).opacity = 0.8;
            mesh.userData.base = ((mesh.material as THREE.MeshStandardMaterial).color ?? new THREE.Color("#fff")).clone();
          }
        });
        model.root.scale.setScalar(TOWER_VISUAL);
        this.ghostModel = { type: g.type, model, ok: null };
        this.scene.add(model.root);
      }
      if (this.ghostModel.ok !== g.ok) {  // green tint where it can go, red where it can't
        this.ghostModel.ok = g.ok;
        const tint = new THREE.Color(g.ok ? "#3ee07a" : "#ff4a4a");
        this.ghostModel.model.root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
          if (!mesh.isMesh || !mat?.color || !mesh.userData.base) return;
          mat.color.copy(mesh.userData.base as THREE.Color).lerp(tint, 0.8);
          if (mat.emissive) mat.emissive.copy(tint).multiplyScalar(0.6);
        });
      }
      this.ghostModel.model.root.visible = true;
      this.ghostModel.model.root.position.set(g.x, 0, g.z);
      this.rangeRing.visible = true;
      this.rangeRing.position.set(g.x, 0.1, g.z);
      this.rangeRing.scale.setScalar(conf?.range ?? 40);
      this.tintRange(g.ok ? "#3ee07a" : "#ff4a4a");
    } else if (this.ghostModel) {
      this.ghostModel.model.root.visible = false;
    }
    void beacons;
  }

  private tintRange(color: string) {
    (this.rangeRing.material as THREE.MeshBasicMaterial).color.set(color);
    const fill = this.rangeRing.children[0] as THREE.Mesh | undefined;
    if (fill) {
      (fill.material as THREE.MeshBasicMaterial).color.set(color);
      (fill.material as THREE.MeshBasicMaterial).opacity = color === "#ffffff" ? 0.07 : 0.2;
    }
  }

  private rangeOf(row: TowerRow): number {
    const conf = this.cfg.towers[row[1]];
    return (conf?.range ?? 40) * levelRange(this.cfg, row[4]);
  }

  private flame(model: TowerModel, aim: number, row: TowerRow, aims?: number[]) {
    const m = model.muzzle.getWorldPosition(new THREE.Vector3());
    const conf = this.cfg.towers[row[1]];
    const range = ((conf?.range as number) ?? 28) * levelRange(this.cfg, row[4]);
    const cone = (conf?.coneDegrees as number) ?? 44;
    model.muzzles.forEach((mz, i) => { // two flames from level 5, four from level 10
      const p = mz.getWorldPosition(new THREE.Vector3());
      this.jetsFiring.push({ id: row[0] * 8 + i, x: p.x, y: p.y, z: p.z, aim: aims?.[i] ?? aim, range, coneDegrees: cone });
    });
    // Wisps of flame curling off the edges of the jet, and a little smoke past its end.
    const half = Math.tan((cone * Math.PI) / 360) * range;
    for (let i = 0; i < 2; i++) {
      const u = 0.25 + Math.random() * 0.7;
      const side = Math.random() < 0.5 ? -1 : 1;
      const across = side * half * Math.pow(u, 0.75) * (0.75 + Math.random() * 0.3);
      const x = m.x + Math.cos(aim) * range * u - Math.sin(aim) * across;
      const z = m.z + Math.sin(aim) * range * u + Math.cos(aim) * across;
      this.fx.glow.emit({ x, y: m.y + Math.random() * 1.5, z, vx: -Math.sin(aim) * side * 4 + Math.cos(aim) * 6,
        vz: Math.cos(aim) * side * 4 + Math.sin(aim) * 6, vy: 4 + Math.random() * 4, life: 0.45 + Math.random() * 0.25,
        size: 3.2, endSize: 0.8, color: "#ffb347", endColor: "#c2290a", alpha: 0.6, drag: 1.5 });
    }
    if (Math.random() < 0.25) {
      const u = 0.85 + Math.random() * 0.2;
      this.fx.smoke.emit({ x: m.x + Math.cos(aim) * range * u, y: m.y + 2, z: m.z + Math.sin(aim) * range * u, vy: 5,
        life: 1.4, size: 3, endSize: 9, color: "#3b3532", alpha: 0.3 });
    }
  }

}

/** The tower owning the first hit object (walking up to a tower model's root), or null. */
export function towerOfHit(hits: THREE.Object3D[], roots: Map<THREE.Object3D, number>): number | null {
  for (const h of hits) {
    for (let o: THREE.Object3D | null = h; o; o = o.parent) {
      const id = roots.get(o);
      if (id !== undefined) return id;
    }
  }
  return null;
}

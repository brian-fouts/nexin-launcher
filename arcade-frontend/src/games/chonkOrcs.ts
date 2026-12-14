// Chonk Sticks' chonks as real monsters (owner: "it has to use a real monster. use the orc"). Warrok the orc from the
// art package (private art, /art/characters/game/warrok.glb), one per chonk, chonkier with every level like the old
// blobs. Rendered by a small three.js scene and copied into the game's 2D canvas between the ground and the labels,
// seen from the same forward-tilted camera as the ice board, so the ground lines up with the 2D layer.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { tiltCamera } from "./iceBoardCamera";
import { OCCLUDER } from "./chonkFountainLogic";
import { WALL_H, WALL_L, WALL_W } from "./chonkWallLogic";
import { CAMERA_DIST, DIE_LEN, ORC_URL, PAD, dyingStep, gaitFor, orcHeight, yawFor } from "./chonkOrcsLogic";
import { contactTimes, easeLine, footAt, footfallsBetween, waterLine } from "./chonkWadeLogic";

/** `z`: height off the ground (units; a thrown chonk in the air), 0 or absent on the ground. */
/** z: height above the ground; spin: a head-over-heels turn about the body's middle (Giant's Arm flight, chonkArm). */
export type OrcDraw = { id: string; x: number; y: number; a: number; r: number; dragged: boolean; z?: number; spin?: number;
  /** 0..1: being pulled along a grapple's rope (step 7 F): a held reaching pose leaning toward the anchor, no gait. */
  pulled?: number; air?: boolean };
/** The pulled pose: the attack clip held at this share of its length (both arms out front, on the rope). */
const PULL_POSE = 0.32, PULL_LEAN = 0.55;
/** A foot planted this frame (wading: a ring where it went in). */
export type Step = { id: string; x: number; y: number; r: number };

type Orc = { root: THREE.Object3D; mixer: THREE.AnimationMixer; acts: Map<string, THREE.AnimationAction>; current: string;
  last: [number, number] | null; speed: number; oneShot: number; dying: number | null; seen: boolean;
  clip: THREE.Plane; line: number; air?: boolean; pos: [number, number, number]; feet: (THREE.Object3D | undefined)[] };

export class ChonkOrcs {
  ready = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 8000);
  private template: THREE.Object3D | null = null;
  private unit = 1;
  private clips = new Map<string, THREE.AnimationClip>();
  private orcs = new Map<string, Orc>();
  private dead = false;
  private dieLen = DIE_LEN;
  private occluder: THREE.Group | null = null;
  private contacts = new Map<string, [number, number][]>(); // walk/run: when each foot is planted (s into the clip)
  /** The ford (inventory plan step 3c, BANK_SWITCH on): the water's depth (m) at a map point, or null (no wading: the
   *  river is deep water and nobody stands in it). Orcs in the water are cut at the water line. */
  water: ((x: number, y: number) => number) | null = null;
  /** The feet planted during the last render (one entry per footfall, in the water or not: the caller decides). */
  readonly steps: Step[] = [];
  private stepPool: Step[] = [];

  constructor() {
    // not in the page: each frame is copied into the 2D canvas (transparent, preserveDrawingBuffer keeps it readable)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.5;
    this.renderer.localClippingEnabled = true; // the water line (each orc its own plane) // the orc's skin is dark: lit up so it reads on the dark banks and in the fog
    const sun = new THREE.DirectionalLight("#fff1dc", 3);
    sun.position.set(-300, 900, 500);
    const front = new THREE.DirectionalLight("#ffffff", 1.6); // from the camera's side: faces aren't black
    front.position.set(0, 300, 900);
    this.scene.add(sun, front, new THREE.HemisphereLight("#eef4ff", "#6b8a4a", 2));
    new GLTFLoader().loadAsync(ORC_URL).then((g) => {
      if (this.dead) return;
      const model = g.scene;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model, true);
      this.unit = box.max.y - box.min.y || 1;
      model.position.y = -box.min.y;
      const wrap = new THREE.Group();
      wrap.add(model);
      this.template = wrap;
      for (const c of g.animations) this.clips.set(c.name, c);
      this.dieLen = this.clips.get("die")?.duration || DIE_LEN;
      this.measureContacts(wrap);
      this.ready = true;
    }).catch(() => { /* no art (local dev): the 2D chonks stay */ });
  }

  /** Samples the walk and run clips once: each foot's height over the cycle, its lowest point = its contact. */
  private measureContacts(model: THREE.Object3D) {
    const probe = SkeletonUtils.clone(model), mixer = new THREE.AnimationMixer(probe), N = 48;
    const feet = FEET.map((n) => probe.getObjectByName(n));
    if (feet.some((f) => !f)) return;
    const p = new THREE.Vector3();
    for (const name of ["walk", "run"]) {
      const clip = this.clips.get(name);
      if (!clip) continue;
      const act = mixer.clipAction(clip); act.play();
      const hs: number[][] = [[], []];
      for (let i = 0; i < N; i++) {
        mixer.setTime((i * clip.duration) / N);
        probe.updateMatrixWorld(true);
        feet.forEach((f, k) => hs[k].push(f!.getWorldPosition(p).y));
      }
      act.stop();
      this.contacts.set(name, contactTimes(hs, clip.duration));
    }
    mixer.stopAllAction();
  }

  /** The water line (units above the feet) this orc is cut at now, eased (0 out of the water or not drawn). */
  lineOf(id: string): number { return this.orcs.get(id)?.line ?? 0; }

  private make(): Orc {
    const root = SkeletonUtils.clone(this.template!);
    const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e5); // keeps y >= -constant: nothing cut until it wades
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      // its own material copies (the clones share the template's): one clipping plane each, the same shader program
      m.material = Array.isArray(m.material) ? m.material.map((x) => cut(x, clip)) : cut(m.material, clip);
    });
    const mixer = new THREE.AnimationMixer(root);
    const acts = new Map<string, THREE.AnimationAction>();
    for (const [name, clip] of this.clips) {
      const a = mixer.clipAction(clip);
      if (name === "attack" || name === "die" || name === "hit") { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      acts.set(name, a);
    }
    acts.get("idle")?.play();
    this.scene.add(root);
    const feet = FEET.map((n) => root.getObjectByName(n));
    return { root, mixer, acts, current: "idle", last: null, speed: 0, oneShot: 0, dying: null, seen: true, clip, line: 0, pos: [0, 0, 0], feet };
  }

  /** Takes an orc out of the scene and frees its own material copies (the textures are the template's, kept). */
  private drop(o: Orc) {
    this.scene.remove(o.root);
    o.mixer.stopAllAction();
    o.root.traverse((x) => { const m = (x as THREE.Mesh).material; if (m) (Array.isArray(m) ? m : [m]).forEach((y) => y.dispose()); });
  }

  private play(o: Orc, name: string, fade = 0.15, rate = 1) {
    const next = o.acts.get(name);
    if (!next || o.current === name) return;
    o.acts.get(o.current === "pulled" ? "attack" : o.current)?.fadeOut(fade);
    next.reset().setEffectiveTimeScale(rate).fadeIn(fade).play();
    o.current = name;
  }

  /** The river fountain (inventory plan step 3b) at (x, y), or none: a depth-only solid (no colour) the size of the
   *  stone, so the part of an orc standing behind it is hidden and the baked sprite under the orc layer shows there. */
  occlude(at: [number, number] | null) {
    if (!at) { if (this.occluder) this.occluder.visible = false; return; }
    if (!this.occluder) {
      const mat = new THREE.MeshBasicMaterial({ colorWrite: false });
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(OCCLUDER.r, OCCLUDER.r, OCCLUDER.h, 32), mat);
      body.position.y = OCCLUDER.h / 2;
      const head = new THREE.Mesh(new THREE.BoxGeometry(OCCLUDER.head.w, OCCLUDER.head.h, OCCLUDER.head.d), mat);
      head.position.set(0, OCCLUDER.head.h / 2, OCCLUDER.head.z);
      g.add(body, head);
      g.traverse((o) => { o.renderOrder = -1; });
      this.scene.add(g);
      this.occluder = g;
    }
    this.occluder.visible = true;
    this.occluder.position.set(at[0], 0, at[1]);
  }

  /** The standing Walls (chonkWall, inventory step 6): a depth-only 24 x 63 x 120 box at each centre, so an orc behind
   *  a Wall is hidden by its stakes (like the fountain's occluder). Boxes are reused; extras hidden. */
  occludeWalls(at: readonly [number, number][]) {
    for (let i = 0; i < Math.max(at.length, this.wallBoxes.length); i++) {
      let b = this.wallBoxes[i];
      if (i >= at.length) { if (b) b.visible = false; continue; }
      if (!b) {
        b = new THREE.Mesh(new THREE.BoxGeometry(WALL_W - 4, WALL_H - 4, WALL_L - 4), new THREE.MeshBasicMaterial({ colorWrite: false }));
        b.renderOrder = -1; this.scene.add(b); this.wallBoxes[i] = b;
      }
      b.visible = true; b.position.set(at[i][0], (WALL_H - 4) / 2, at[i][1]);
    }
  }
  private wallBoxes: THREE.Mesh[] = [];

  /** A chonk threw its hook: a quick swing (the attack clip, sped up to the throw). */
  thrown(id: string) {
    const o = this.orcs.get(id);
    if (!o || o.dying !== null) return;
    this.play(o, "attack", 0.08, 2.2);
    o.oneShot = 0.6;
  }

  /** Giant's Arm: the thrower heaves (the attack clip slowed to the 0.6 s flight: a big two-handed lob, not the quick
   *  hook flick); the thrown one flails (the hit clip) while it tumbles, see render's `spin`. */
  heaved(by: string, thrown: string) {
    const o = this.orcs.get(by);
    if (o && o.dying === null) { this.play(o, "attack", 0.1, 1.1); o.oneShot = 0.75; }
    const t = this.orcs.get(thrown);
    if (t && t.dying === null) { this.play(t, "hit", 0.08, 0.8); t.oneShot = 0.6; }
  }

  /** Giant's Arm: the thrown chonk came down: it takes the landing (the hit clip again, full speed). */
  landed(id: string) {
    const o = this.orcs.get(id);
    if (!o || o.dying !== null) return;
    o.acts.get(o.current === "pulled" ? "attack" : o.current)?.fadeOut(0.05); // (whatever it was: the flail, the rope pose)
    o.current = ""; this.play(o, "hit", 0.05, 1.3); o.oneShot = 0.45;
  }

  /** A chonk was chomped: it falls where it stood (it's gone from the view; the body lies there a moment). */
  died(id: string) {
    const o = this.orcs.get(id);
    if (!o || o.dying !== null) return;
    o.dying = 0;
    this.play(o, "die", 0.1);
  }

  /** Renders the chonks at the arena's size on screen (w x h pixels for the arena, plus PAD all round). */
  render(list: OrcDraw[], arena: [number, number], w: number, h: number, dt: number): HTMLCanvasElement | null {
    if (!this.ready || w < 2 || h < 2) return null;
    const [W, H] = arena;
    for (const o of this.orcs.values()) o.seen = false;
    for (const s of this.steps) this.stepPool.push(s);
    this.steps.length = 0;
    for (const d of list) {
      let o = this.orcs.get(d.id);
      if (o && o.dying !== null) { // dying: it holds where it fell until its die clip ends (dyingStep), then a listing is a respawn
        if (dyingStep(o.dying, true, this.dieLen) === "hold") { o.seen = true; continue; }
        this.drop(o); this.orcs.delete(d.id); o = undefined;
      }
      if (!o) { o = this.make(); this.orcs.set(d.id, o); }
      o.seen = true;
      if (o.last && dt > 0) {
        const v = Math.hypot(d.x - o.last[0], d.y - o.last[1]) / dt;
        o.speed += (v - o.speed) * Math.min(1, dt * 8);
      }
      o.last = [d.x, d.y];
      o.root.position.set(d.x, d.z ?? 0, d.y);
      o.air = !!d.air || (d.z ?? 0) > 1; // held, thrown or on the rope: out of the water (no water line)
      o.pos[0] = d.x; o.pos[1] = d.y; o.pos[2] = d.a;
      o.root.scale.setScalar(orcHeight(d.r) / this.unit);
      if (d.spin) { // tumbling about its middle (half its height up): turn, then move the feet so the middle stays put
        const hc = orcHeight(d.r) / 2, yaw = yawFor(d.a), s = d.spin;
        o.root.rotation.set(s, yaw, 0, "YXZ");
        const fwd = hc * Math.sin(s); // the feet swing forward/back along its facing and up/down
        o.root.position.x += -Math.sin(yaw) * fwd; o.root.position.z += -Math.cos(yaw) * fwd;
        o.root.position.y += hc * (1 - Math.cos(s));
      } else o.root.rotation.set((d.pulled ?? 0) * PULL_LEAN, yawFor(d.a), 0, "YXZ"); // (pulled: leaning into the rope)
      o.oneShot = Math.max(0, o.oneShot - dt);
      if (d.pulled && !d.dragged) { // on the rope: the attack clip held at its reach (arms out to the rope), no footsteps
        const act = o.acts.get("attack");
        if (act && o.current !== "pulled") {
          o.acts.get(o.current)?.fadeOut(0.1);
          act.reset().setEffectiveTimeScale(0).fadeIn(0.1).play();
          act.time = act.getClip().duration * PULL_POSE;
          o.current = "pulled"; o.oneShot = 0;
        }
      } else if (d.dragged || (d.spin && o.oneShot <= 0)) this.play(o, "hit", 0.1); // dragged, or still flailing through a throw
      else if (o.oneShot <= 0) {
        const g = gaitFor(o.speed, d.r);
        this.play(o, g.clip, 0.2);
        o.acts.get(g.clip)?.setEffectiveTimeScale(g.rate);
      }
    }
    for (const [id, o] of this.orcs) {
      if (o.dying !== null) {
        o.dying += dt;
        if (dyingStep(o.dying, false, this.dieLen) === "gone") { this.drop(o); this.orcs.delete(id); continue; }
      } else if (!o.seen) { this.drop(o); this.orcs.delete(id); continue; } // out of sight (fog) or gone
      // the water line: where the ford's surface cuts it (a body lying in it sits half under), eased so it never pops
      const depth = this.water && !o.air ? this.water(o.pos[0], o.pos[1]) : 0, r = o.root.scale.x * this.unit / 4.5;
      o.line = o.air ? 0 : easeLine(o.line, waterLine(depth, r, o.dying !== null), dt); // (in the air: no line at once)
      o.clip.constant = o.line > 0.5 ? -o.line : 1e5;
      // footfalls: the walk/run clip passing a foot's contact time
      const gait = o.dying === null && (o.current === "walk" || o.current === "run") ? o.acts.get(o.current) : undefined;
      const t0 = gait?.time ?? 0;
      o.mixer.update(dt);
      const cs = gait && this.contacts.get(o.current);
      if (gait && cs) for (const i of footfallsBetween(t0, gait.time, gait.getClip().duration, cs)) {
        // where that foot really is (its bone in the world: x, z = the map's x, y), else beside the body on its side
        const s = this.stepPool.pop() ?? { id: "", x: 0, y: 0, r: 0 }, bone = o.feet[cs[i][1]];
        if (bone) { o.root.updateMatrixWorld(true); bone.getWorldPosition(FOOT); s.x = FOOT.x; s.y = FOOT.z; }
        else [s.x, s.y] = footAt(o.pos[0], o.pos[1], o.pos[2], r, cs[i][1]);
        s.id = id; s.r = r;
        this.steps.push(s);
      }
    }
    // frame the arena plus PAD (tall orcs at the top edge stand out of it), tilted like the ice board
    tiltCamera(this.camera, W / 2, H / 2, W / 2 + PAD, H / 2 + PAD, undefined, CAMERA_DIST);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = this.renderer.domElement;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
    this.renderer.render(this.scene, this.camera);
    return c;
  }

  dispose() {
    this.dead = true;
    this.renderer.dispose();
  }
}

const FEET = ["mixamorigLeftFoot", "mixamorigRightFoot"], FOOT = new THREE.Vector3();

/** A material copy cut by `plane` (the orc's water line). */
function cut(m: THREE.Material, plane: THREE.Plane): THREE.Material {
  const c = m.clone();
  c.clippingPlanes = [plane];
  return c;
}

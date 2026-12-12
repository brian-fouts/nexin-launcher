// Chonk Sticks' chonks as real monsters (owner: "it has to use a real monster. use the orc"). Warrok the orc from the
// art package (private art, /art/characters/game/warrok.glb), one per chonk, chonkier with every level like the old
// blobs. Rendered by a small three.js scene and copied into the game's 2D canvas between the ground and the labels,
// seen from the same forward-tilted camera as the ice board, so the ground lines up with the 2D layer.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { tiltCamera } from "./iceBoardCamera";
import { OCCLUDER } from "./chonkFountainLogic";
import { CAMERA_DIST, DIE_LEN, ORC_URL, PAD, dyingStep, gaitFor, orcHeight, yawFor } from "./chonkOrcsLogic";

export type OrcDraw = { id: string; x: number; y: number; a: number; r: number; dragged: boolean };

type Orc = { root: THREE.Object3D; mixer: THREE.AnimationMixer; acts: Map<string, THREE.AnimationAction>; current: string;
  last: [number, number] | null; speed: number; oneShot: number; dying: number | null; seen: boolean };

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

  constructor() {
    // not in the page: each frame is copied into the 2D canvas (transparent, preserveDrawingBuffer keeps it readable)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.5; // the orc's skin is dark: lit up so it reads on the dark banks and in the fog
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
      this.ready = true;
    }).catch(() => { /* no art (local dev): the 2D chonks stay */ });
  }

  private make(): Orc {
    const root = SkeletonUtils.clone(this.template!);
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
    const mixer = new THREE.AnimationMixer(root);
    const acts = new Map<string, THREE.AnimationAction>();
    for (const [name, clip] of this.clips) {
      const a = mixer.clipAction(clip);
      if (name === "attack" || name === "die" || name === "hit") { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      acts.set(name, a);
    }
    acts.get("idle")?.play();
    this.scene.add(root);
    return { root, mixer, acts, current: "idle", last: null, speed: 0, oneShot: 0, dying: null, seen: true };
  }

  private play(o: Orc, name: string, fade = 0.15, rate = 1) {
    const next = o.acts.get(name);
    if (!next || o.current === name) return;
    o.acts.get(o.current)?.fadeOut(fade);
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

  /** A chonk threw its hook: a quick swing (the attack clip, sped up to the throw). */
  thrown(id: string) {
    const o = this.orcs.get(id);
    if (!o || o.dying !== null) return;
    this.play(o, "attack", 0.08, 2.2);
    o.oneShot = 0.6;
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
    for (const d of list) {
      let o = this.orcs.get(d.id);
      if (o && o.dying !== null) { // dying: it holds where it fell until its die clip ends (dyingStep), then a listing is a respawn
        if (dyingStep(o.dying, true, this.dieLen) === "hold") { o.seen = true; continue; }
        this.scene.remove(o.root); this.orcs.delete(d.id); o = undefined;
      }
      if (!o) { o = this.make(); this.orcs.set(d.id, o); }
      o.seen = true;
      if (o.last && dt > 0) {
        const v = Math.hypot(d.x - o.last[0], d.y - o.last[1]) / dt;
        o.speed += (v - o.speed) * Math.min(1, dt * 8);
      }
      o.last = [d.x, d.y];
      o.root.position.set(d.x, 0, d.y);
      o.root.rotation.y = yawFor(d.a);
      o.root.scale.setScalar(orcHeight(d.r) / this.unit);
      o.oneShot = Math.max(0, o.oneShot - dt);
      if (d.dragged) this.play(o, "hit", 0.1);
      else if (o.oneShot <= 0) {
        const g = gaitFor(o.speed, d.r);
        this.play(o, g.clip, 0.2);
        o.acts.get(g.clip)?.setEffectiveTimeScale(g.rate);
      }
    }
    for (const [id, o] of this.orcs) {
      if (o.dying !== null) {
        o.dying += dt;
        if (dyingStep(o.dying, false, this.dieLen) === "gone") { this.scene.remove(o.root); this.orcs.delete(id); continue; }
      } else if (!o.seen) { this.scene.remove(o.root); this.orcs.delete(id); continue; } // out of sight (fog) or gone
      o.mixer.update(dt);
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
